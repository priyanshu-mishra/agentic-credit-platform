from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from aegis.contracts.financial import ArtifactKind, ArtifactRecord
from aegis.contracts.ids import sha256_hex
from aegis.data.raw_store import ArtifactIntegrityError, RawStore

WHEN = datetime(2026, 12, 8, 12, 0, tzinfo=UTC)


def put(
    store: RawStore, raw: bytes, uri: str = "https://data.sec.gov/a.json", issuer: str = "UPS"
) -> tuple[ArtifactRecord, bool]:
    kind: ArtifactKind = "sec_submissions"
    return store.put(
        raw,
        uri=uri,
        issuer_id=issuer,
        kind=kind,
        media_type="application/json",
        fetched_at=WHEN,
        license_note="note",
    )


def test_put_idempotent(tmp_path: Path) -> None:
    store = RawStore(tmp_path)
    rec1, created1 = put(store, b'{"a":1}')
    rec2, created2 = put(store, b'{"a":1}')
    assert created1 and not created2
    assert rec1 == rec2
    assert len(store.records()) == 1
    manifest = json.loads((tmp_path / "manifest.json").read_text())
    assert manifest["version"] == 1 and len(manifest["artifacts"]) == 1


def test_record_fields_and_read(tmp_path: Path) -> None:
    store = RawStore(tmp_path)
    raw = b'{"a":1}'
    rec, _ = put(store, raw)
    assert rec.sha256 == sha256_hex(raw)
    assert rec.storage_key == f"sec/{sha256_hex(raw)}.json.gz"
    assert rec.byte_size == len(raw)
    assert store.read(sha256_hex(raw)) == raw
    store.verify_all()


def test_gzip_deterministic(tmp_path: Path) -> None:
    a, b = RawStore(tmp_path / "a"), RawStore(tmp_path / "b")
    raw = b"x" * 1000
    put(a, raw)
    put(b, raw)
    name = f"sec/{sha256_hex(raw)}.json.gz"
    assert (tmp_path / "a" / name).read_bytes() == (tmp_path / "b" / name).read_bytes()


def test_corruption_detected(tmp_path: Path) -> None:
    import gzip

    store = RawStore(tmp_path)
    raw = b'{"a":1}'
    put(store, raw)
    path = tmp_path / "sec" / f"{sha256_hex(raw)}.json.gz"
    path.write_bytes(gzip.compress(b"tampered"))
    with pytest.raises(ArtifactIntegrityError):
        store.read(sha256_hex(raw))
    with pytest.raises(ArtifactIntegrityError):
        store.verify_all()
    path.write_bytes(b"not gzip")
    with pytest.raises(ArtifactIntegrityError):
        store.read(sha256_hex(raw))
    path.unlink()
    with pytest.raises(ArtifactIntegrityError):
        store.verify_all()


def test_manifest_sorted(tmp_path: Path) -> None:
    store = RawStore(tmp_path)
    put(store, b"3", uri="https://data.sec.gov/z.json", issuer="VOD")
    put(store, b"2", uri="https://data.sec.gov/b.json", issuer="UPS")
    put(store, b"1", uri="https://data.sec.gov/a.json", issuer="UPS")
    manifest = json.loads((tmp_path / "manifest.json").read_text())
    keys = [(a["issuer_id"], a["kind"], a["uri"], a["sha256"]) for a in manifest["artifacts"]]
    assert keys == sorted(keys)
    assert (tmp_path / "manifest.json").read_text().endswith("\n")


def test_non_sec_uri_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        put(RawStore(tmp_path), b"x", uri="https://evil.example.com/a.json")
    assert not (tmp_path / "manifest.json").exists()
