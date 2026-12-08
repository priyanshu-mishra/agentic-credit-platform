"""Content-addressed raw artifact store (gzip on disk, sha256 of uncompressed bytes).

``storage_key`` is relative to the store root: ``sec/<sha256>.json.gz``. The manifest at
``<root>/manifest.json`` lists every artifact, sorted for stable diffs.
"""

from __future__ import annotations

import gzip
import io
import json
import os
import tempfile
from datetime import datetime
from pathlib import Path

from aegis.contracts.financial import ArtifactKind, ArtifactRecord
from aegis.contracts.ids import sha256_hex

DEFAULT_ROOT = Path(__file__).resolve().parents[3] / "data" / "raw"
_SUBDIR = "sec"


class ArtifactIntegrityError(Exception):
    """Stored artifact is missing or does not match its recorded sha256."""


def _atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def _gzip_deterministic(raw: bytes) -> bytes:
    buffer = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buffer, mtime=0) as gz:
        gz.write(raw)
    return buffer.getvalue()


class RawStore:
    def __init__(self, root: Path | None = None) -> None:
        self._root = root if root is not None else DEFAULT_ROOT
        self._manifest = self._root / "manifest.json"

    @property
    def root(self) -> Path:
        return self._root

    def records(self) -> tuple[ArtifactRecord, ...]:
        if not self._manifest.exists():
            return ()
        data = json.loads(self._manifest.read_text(encoding="utf-8"))
        return tuple(ArtifactRecord.model_validate(item) for item in data["artifacts"])

    def put(
        self,
        raw: bytes,
        *,
        uri: str,
        issuer_id: str,
        kind: ArtifactKind,
        media_type: str,
        fetched_at: datetime,
        license_note: str,
    ) -> tuple[ArtifactRecord, bool]:
        sha = sha256_hex(raw)
        existing = self.records()
        for record in existing:
            if record.sha256 == sha:
                return record, False
        storage_key = f"{_SUBDIR}/{sha}.json.gz"
        record = ArtifactRecord(
            sha256=sha,
            uri=uri,
            issuer_id=issuer_id,
            kind=kind,
            fetched_at=fetched_at,
            media_type=media_type,
            byte_size=len(raw),
            storage_key=storage_key,
            license_note=license_note,
        )
        _atomic_write(self._root / storage_key, _gzip_deterministic(raw))
        self._write_manifest((*existing, record))
        return record, True

    def read(self, sha256: str) -> bytes:
        path = self._root / _SUBDIR / f"{sha256}.json.gz"
        try:
            raw = gzip.decompress(path.read_bytes())
        except FileNotFoundError as exc:
            raise ArtifactIntegrityError(f"missing artifact {sha256}") from exc
        except (OSError, EOFError) as exc:
            raise ArtifactIntegrityError(f"corrupt artifact {sha256}") from exc
        if sha256_hex(raw) != sha256:
            raise ArtifactIntegrityError(f"sha256 mismatch for artifact {sha256}")
        return raw

    def verify_all(self) -> None:
        for record in self.records():
            raw = self.read(record.sha256)
            if len(raw) != record.byte_size:
                raise ArtifactIntegrityError(f"size mismatch for artifact {record.sha256}")

    def _write_manifest(self, records: tuple[ArtifactRecord, ...]) -> None:
        ordered = sorted(records, key=lambda r: (r.issuer_id, r.kind, r.uri, r.sha256))
        payload = {"version": 1, "artifacts": [r.model_dump(mode="json") for r in ordered]}
        text = json.dumps(payload, indent=2, ensure_ascii=False) + "\n"
        _atomic_write(self._manifest, text.encode("utf-8"))
