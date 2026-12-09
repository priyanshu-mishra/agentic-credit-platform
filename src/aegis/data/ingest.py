"""Owner-run SEC ingestion: fetch submissions (+ history files) and companyfacts."""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections.abc import Callable, Sequence
from datetime import UTC, datetime

from aegis.config import Settings
from aegis.contracts.financial import ArtifactKind, ArtifactRecord, IssuerConfig
from aegis.data.mapping import get_issuer
from aegis.data.raw_store import RawStore
from aegis.data.sources.sec import (
    SecClient,
    SecHttpError,
    companyfacts_url,
    submissions_file_url,
    submissions_url,
)

LICENSE_NOTE = "SEC EDGAR public filing content; free to access and reuse per SEC webmaster FAQ"
MEDIA_TYPE = "application/json"


_SUFFIXES = frozenset(
    {
        "inc",
        "incorporated",
        "corp",
        "corporation",
        "co",
        "company",
        "plc",
        "ltd",
        "limited",
        "public",
    }
)


def _normalize_name(name: str) -> str:
    """Casefold; drop /ST/ tags, punctuation, a leading 'the' and trailing corporate suffixes."""
    text = re.sub(r"/[A-Za-z]{2,3}/", " ", name.casefold())
    text = re.sub(r"[^\w\s]", " ", text)
    words = text.split()
    if words and words[0] == "the":
        words = words[1:]
    while words and words[-1] in _SUFFIXES:
        words.pop()
    return " ".join(words)


def check_submissions_name(doc: dict[str, object], issuer: IssuerConfig) -> None:
    """Fail closed if the SEC entity name does not match the configured issuer name."""
    expected = _normalize_name(issuer.name)
    names: list[str] = []
    name = doc.get("name")
    if isinstance(name, str):
        names.append(name)
    former = doc.get("formerNames")
    if isinstance(former, list):
        names.extend(
            f["name"] for f in former if isinstance(f, dict) and isinstance(f.get("name"), str)
        )
    if expected and any(_normalize_name(n) == expected for n in names):
        return
    raise ValueError(
        f"SEC name mismatch for {issuer.issuer_id}: configured {issuer.name!r}, "
        f"submissions name {name!r} (cik {issuer.cik}); nothing stored"
    )


def _utc_now() -> datetime:
    return datetime.now(UTC)


def ingest_issuer(
    client: SecClient,
    store: RawStore,
    issuer: IssuerConfig,
    now: Callable[[], datetime],
) -> list[tuple[ArtifactRecord, bool]]:
    if issuer.cik is None:
        raise ValueError(f"issuer {issuer.issuer_id} has no cik; SEC ingest requires a cik")
    cik = issuer.cik
    results: list[tuple[ArtifactRecord, bool]] = []

    def stamp() -> datetime:
        fetched_at = now()
        if fetched_at.tzinfo is None or fetched_at.utcoffset() is None:
            raise ValueError("now() must return a timezone-aware datetime")
        return fetched_at.astimezone(UTC)

    def store_raw(raw: bytes, url: str, kind: ArtifactKind, fetched_at: datetime) -> None:
        results.append(
            store.put(
                raw,
                uri=url,
                issuer_id=issuer.issuer_id,
                kind=kind,
                media_type=MEDIA_TYPE,
                fetched_at=fetched_at,
                license_note=LICENSE_NOTE,
            )
        )

    def fetch(url: str, kind: ArtifactKind) -> bytes:
        raw = client.get(url)
        store_raw(raw, url, kind, stamp())
        return raw

    main_url = submissions_url(cik)
    main_raw = client.get(main_url)
    main_fetched_at = stamp()
    doc = json.loads(main_raw)
    check_submissions_name(doc, issuer)  # validate before anything is stored
    store_raw(main_raw, main_url, "sec_submissions", main_fetched_at)
    files = doc.get("filings", {}).get("files", [])
    for entry in files:
        fetch(submissions_file_url(entry["name"]), "sec_submissions")
    fetch(companyfacts_url(cik), "sec_companyfacts")
    return results


def ingest_main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="aegis ingest")
    parser.add_argument("source", choices=["sec"])
    parser.add_argument("--issuer", nargs="+", required=True, metavar="ID")
    args = parser.parse_args(list(argv) if argv is not None else None)

    settings = Settings(_env_file=".env")
    user_agent = (settings.sec_user_agent or "").strip()
    if not user_agent:
        print(
            "AEGIS_SEC_USER_AGENT must be set in .env as 'Name email@domain'",
            file=sys.stderr,
        )
        return 2
    try:
        issuers = [get_issuer(issuer_id) for issuer_id in args.issuer]
    except KeyError as exc:
        print(f"unknown issuer: {exc.args[0]}", file=sys.stderr)
        return 2

    store = RawStore()
    try:
        with SecClient(user_agent) as client:
            for issuer in issuers:
                for record, created in ingest_issuer(client, store, issuer, _utc_now):
                    state = "created" if created else "existing"
                    print(
                        f"{issuer.issuer_id} {record.kind} {record.sha256[:12]} "
                        f"{state} {record.byte_size} bytes"
                    )
    except SecHttpError as exc:
        print(f"SEC request failed: {exc}", file=sys.stderr)
        return 1
    except ValueError as exc:
        print(f"ingest error: {exc}", file=sys.stderr)
        return 2
    return 0
