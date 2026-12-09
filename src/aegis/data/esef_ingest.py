"""Owner-run ESEF ingest: validate a locally downloaded report package, extract facts, store both.

``aegis ingest esef --issuer DHL --file <zip> --published-at <ISO with tz>
--source-url <https url> [--fiscal-year-end YYYY-MM-DD]``

Artifacts go to the gitignored local store (``data/raw-local``); nothing is redistributed.
Every failed check exits 2 and stores nothing.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from pathlib import Path

from aegis.contracts.financial import IssuerConfig
from aegis.contracts.ids import sha256_hex
from aegis.data.mapping import get_issuer
from aegis.data.raw_store import RawStore, local_store
from aegis.data.sources import esef

ESEF_FORM = "ESEF-AFR"
LICENSE_NOTE = (
    "ESEF annual financial report as published by the issuer; "
    "stored locally only, not redistributed"
)


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _fail(message: str) -> int:
    print(f"esef ingest refused: {message}", file=sys.stderr)
    return 2


def esef_ingest_main(
    argv: Sequence[str] | None = None,
    *,
    store: RawStore | None = None,
    now: Callable[[], datetime] = _utc_now,
    issuer_lookup: Callable[[str], IssuerConfig] = get_issuer,
    extractor: Callable[..., bytes] = esef.extract_facts,
) -> int:
    parser = argparse.ArgumentParser(prog="aegis ingest esef")
    parser.add_argument("--issuer", required=True, metavar="ID")
    parser.add_argument("--file", required=True, type=Path, metavar="ZIP")
    parser.add_argument("--published-at", required=True, metavar="ISO8601_WITH_TZ")
    parser.add_argument("--source-url", required=True, metavar="HTTPS_URL")
    parser.add_argument("--fiscal-year-end", default=None, metavar="YYYY-MM-DD")
    try:
        args = parser.parse_args(list(argv) if argv is not None else None)
    except SystemExit as exc:
        return 2 if exc.code not in (0, None) else 0

    try:
        issuer = issuer_lookup(args.issuer)
    except KeyError:
        return _fail(f"unknown issuer {args.issuer!r}")
    if issuer.lei is None:
        return _fail(f"issuer {issuer.issuer_id} has no LEI configured")
    if ESEF_FORM not in issuer.allowed_forms:
        return _fail(f"{ESEF_FORM} is not in allowed_forms for {issuer.issuer_id}")
    if not args.source_url.startswith("https://"):
        return _fail("--source-url must be an https URL")
    try:
        published_at = datetime.fromisoformat(args.published_at)
    except ValueError:
        return _fail(f"--published-at {args.published_at!r} is not an ISO 8601 timestamp")
    if published_at.tzinfo is None or published_at.utcoffset() is None:
        return _fail("--published-at must include a timezone offset (publication time matters)")
    fetched_at = now()
    if fetched_at.tzinfo is None or fetched_at.utcoffset() is None:
        raise ValueError("now() must return a timezone-aware datetime")
    if published_at > fetched_at:
        return _fail("--published-at is in the future")
    if not args.file.is_file():
        return _fail(f"file not found: {args.file}")

    try:
        facts_raw = extractor(
            args.file,
            issuer=issuer,
            published_at=published_at,
            source_url=args.source_url,
            fiscal_year_end=args.fiscal_year_end,
        )
    except esef.EsefError as exc:
        return _fail(str(exc))
    package_raw = args.file.read_bytes()
    doc = json.loads(facts_raw)

    target = store if store is not None else local_store()
    # One fact file per package: a re-run with another --published-at (or Arelle version) would
    # otherwise keep both, and the earlier declared time would leak the data early.
    for record in target.records():
        if record.kind != "esef_facts" or record.sha256 == sha256_hex(facts_raw):
            continue
        if json.loads(target.read(record.sha256))["package_sha256"] == doc["package_sha256"]:
            return _fail(
                f"package {doc['package_sha256'][:12]} already extracted as esef_facts "
                f"{record.sha256[:12]} with different content; remove that entry from "
                "data/raw-local (and the DB) before re-ingesting"
            )
    stamp = fetched_at.astimezone(UTC)
    package_record, package_new = target.put(
        package_raw,
        uri=args.source_url,
        issuer_id=issuer.issuer_id,
        kind="esef_package",
        media_type="application/zip",
        fetched_at=stamp,
        license_note=LICENSE_NOTE,
    )
    facts_record, facts_new = target.put(
        facts_raw,
        uri=args.source_url,
        issuer_id=issuer.issuer_id,
        kind="esef_facts",
        media_type="application/json",
        fetched_at=stamp,
        license_note=LICENSE_NOTE,
    )
    excluded = doc["excluded"]
    print(
        f"{issuer.issuer_id} esef_package {package_record.sha256[:12]} "
        f"({'new' if package_new else 'existing'}); "
        f"esef_facts {facts_record.sha256[:12]} ({'new' if facts_new else 'existing'}); "
        f"facts={len(doc['facts'])} fiscal_year_end={doc['fiscal_year_end']} "
        f"excluded: dimensional={excluded['dimensional']} non_numeric={excluded['non_numeric']} "
        f"nil={excluded['nil']} non_monetary={excluded['non_monetary']}"
    )
    return 0
