"""Owner-run SEC ingestion: fetch submissions (+ history files) and companyfacts."""

from __future__ import annotations

import argparse
import json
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


def _utc_now() -> datetime:
    return datetime.now(UTC)


def ingest_issuer(
    client: SecClient,
    store: RawStore,
    issuer: IssuerConfig,
    now: Callable[[], datetime],
) -> list[tuple[ArtifactRecord, bool]]:
    results: list[tuple[ArtifactRecord, bool]] = []

    def fetch(url: str, kind: ArtifactKind) -> bytes:
        raw = client.get(url)
        fetched_at = now()
        if fetched_at.tzinfo is None or fetched_at.utcoffset() is None:
            raise ValueError("now() must return a timezone-aware datetime")
        results.append(
            store.put(
                raw,
                uri=url,
                issuer_id=issuer.issuer_id,
                kind=kind,
                media_type=MEDIA_TYPE,
                fetched_at=fetched_at.astimezone(UTC),
                license_note=LICENSE_NOTE,
            )
        )
        return raw

    main_raw = fetch(submissions_url(issuer.cik), "sec_submissions")
    doc = json.loads(main_raw)
    files = doc.get("filings", {}).get("files", [])
    for entry in files:
        fetch(submissions_file_url(entry["name"]), "sec_submissions")
    fetch(companyfacts_url(issuer.cik), "sec_companyfacts")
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
