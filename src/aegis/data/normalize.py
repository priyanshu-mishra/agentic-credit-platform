"""Parse SEC submissions/companyfacts and ESEF facts artifacts into immutable filings and facts.

Pure functions: bytes in, typed records out. No network, no database.
JSON numbers are parsed straight to ``Decimal`` so no float rounding ever occurs.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from aegis.contracts.financial import FactRecord, FilingRecord, IssuerConfig, esef_accession
from aegis.contracts.ids import content_id

NORMALIZER_VERSION = "sec-normalizer/1"


@dataclass(frozen=True)
class ParseResult:
    facts: tuple[FactRecord, ...]
    rejected: Counter[str] = field(default_factory=Counter)


def _load(raw: bytes) -> Any:
    return json.loads(raw, parse_float=Decimal, parse_int=Decimal)


def _pointer(*parts: str | int) -> str:
    escaped = (str(p).replace("~", "~0").replace("/", "~1") for p in parts)
    return "/" + "/".join(escaped)


def parse_submissions(
    raw: bytes, issuer: IssuerConfig, artifact_sha256: str
) -> tuple[FilingRecord, ...]:
    """Filings of allowed forms with their SEC acceptance timestamps.

    Accepts both the main submissions document (``filings.recent``) and the
    additional history files (columnar arrays at the top level).
    """
    doc = _load(raw)
    columns = doc["filings"]["recent"] if "filings" in doc else doc
    accessions = columns["accessionNumber"]
    out: list[FilingRecord] = []
    for i, accession in enumerate(accessions):
        form = columns["form"][i]
        if form not in issuer.allowed_forms:
            continue
        accepted = str(columns["acceptanceDateTime"][i])
        out.append(
            FilingRecord(
                accession=accession,
                issuer_id=issuer.issuer_id,
                form=form,
                accepted_at=datetime.fromisoformat(accepted.replace("Z", "+00:00")),
                filed_date=date.fromisoformat(columns["filingDate"][i]),
                artifact_sha256=artifact_sha256,
            )
        )
    return tuple(out)


def fact_id_for(
    issuer_id: str,
    taxonomy: str,
    concept: str,
    unit: str,
    start: date | None,
    end: date,
    accession: str,
    value: Decimal,
) -> str:
    return content_id(
        "fct",
        {
            "issuer": issuer_id,
            "taxonomy": taxonomy,
            "concept": concept,
            "unit": unit,
            "start": start.isoformat() if start else None,
            "end": end.isoformat(),
            "accession": accession,
            "value": str(value),
        },
    )


def parse_companyfacts(
    raw: bytes,
    issuer: IssuerConfig,
    artifact_sha256: str,
    filings: Mapping[str, FilingRecord],
) -> ParseResult:
    """Facts in the issuer's accounting taxonomy from allowed forms.

    A fact is rejected (and counted by reason) when its form is not allowed or its
    accession has no known acceptance time: availability cannot be established, so it
    must not enter as-of queries (fail closed).
    """
    doc = _load(raw)
    taxonomy = issuer.accounting_standard
    concepts: Mapping[str, Any] = doc.get("facts", {}).get(taxonomy, {})
    rejected: Counter[str] = Counter()
    facts: dict[str, FactRecord] = {}
    for concept, body in concepts.items():
        for unit, entries in body.get("units", {}).items():
            for index, entry in enumerate(entries):
                form = entry.get("form", "")
                if form not in issuer.allowed_forms:
                    rejected["form_not_allowed"] += 1
                    continue
                accession = entry["accn"]
                filing = filings.get(accession)
                if filing is None:
                    rejected["acceptance_unknown"] += 1
                    continue
                start = date.fromisoformat(entry["start"]) if "start" in entry else None
                end = date.fromisoformat(entry["end"])
                value = Decimal(entry["val"])
                fid = fact_id_for(
                    issuer.issuer_id, taxonomy, concept, unit, start, end, accession, value
                )
                if fid in facts:
                    rejected["exact_duplicate"] += 1
                    continue
                facts[fid] = FactRecord(
                    fact_id=fid,
                    issuer_id=issuer.issuer_id,
                    taxonomy=taxonomy,
                    concept=concept,
                    unit=unit,
                    period_start=start,
                    period_end=end,
                    value=value,
                    accession=accession,
                    form=form,
                    available_at=filing.accepted_at,
                    artifact_sha256=artifact_sha256,
                    locator=_pointer("facts", taxonomy, concept, "units", unit, index),
                )
    return ParseResult(facts=tuple(facts.values()), rejected=rejected)


# --------------------------------------------------------------------------- ESEF

ESEF_FACTS_SCHEMA = "aegis-esef-facts/1"
ESEF_FORM = "ESEF-AFR"
_IFRS_NAMESPACE = re.compile(r"^https?://xbrl\.ifrs\.org/taxonomy/\d{4}-\d{2}-\d{2}/ifrs-full$")
_CURRENCY = re.compile(r"^[A-Z]{3}$")


class EsefParseError(ValueError):
    """The esef_facts artifact cannot be trusted for this issuer (fail closed)."""


def _aware_ts(raw: str) -> datetime:
    value = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if value.tzinfo is None or value.utcoffset() is None:
        raise EsefParseError("published_at must be timezone-aware")
    return value.astimezone(UTC)


def parse_esef_facts(
    raw: bytes, issuer: IssuerConfig, artifact_sha256: str
) -> tuple[FilingRecord, ParseResult]:
    """One ESEF annual report (extracted by ``aegis ingest esef``) -> filing + facts.

    ESEF has no regulator acceptance timestamp: availability is the owner-declared
    ``published_at``. Only ``ifrs-full`` concepts are kept; issuer extension concepts are
    counted as rejected, never guessed onto canonical items. The entity LEI must equal the
    configured LEI, else the whole artifact is refused.
    """
    doc = _load(raw)
    if doc.get("schema") != ESEF_FACTS_SCHEMA:
        raise EsefParseError(f"unsupported esef_facts schema: {doc.get('schema')!r}")
    if doc.get("issuer_id") != issuer.issuer_id:
        raise EsefParseError(
            f"artifact is for issuer {doc.get('issuer_id')!r}, not {issuer.issuer_id!r}"
        )
    if issuer.lei is None or doc.get("lei") != issuer.lei:
        raise EsefParseError(
            f"{issuer.issuer_id}: LEI {doc.get('lei')!r} does not match configured {issuer.lei!r}"
        )
    if ESEF_FORM not in issuer.allowed_forms:
        raise EsefParseError(f"{issuer.issuer_id}: {ESEF_FORM} is not an allowed form")

    published_at = _aware_ts(str(doc["published_at"]))
    fiscal_year_end = date.fromisoformat(str(doc["fiscal_year_end"]))
    if published_at.date() < fiscal_year_end:
        raise EsefParseError("published_at precedes the fiscal year end it reports")

    filing = FilingRecord(
        accession=esef_accession(issuer.lei, fiscal_year_end.year, artifact_sha256),
        issuer_id=issuer.issuer_id,
        form=ESEF_FORM,
        accepted_at=published_at,
        filed_date=published_at.date(),
        artifact_sha256=artifact_sha256,
    )

    taxonomy = "ifrs-full"
    rejected: Counter[str] = Counter()
    facts: dict[str, FactRecord] = {}
    for index, entry in enumerate(doc.get("facts", [])):
        if entry.get("prefix") != taxonomy or not _IFRS_NAMESPACE.match(
            str(entry.get("namespace", ""))
        ):
            rejected["extension_concept"] += 1
            continue
        unit = str(entry.get("unit", ""))
        if not _CURRENCY.match(unit):
            rejected["non_monetary"] += 1
            continue
        start_raw = entry.get("period_start")
        start = date.fromisoformat(str(start_raw)) if start_raw is not None else None
        end = date.fromisoformat(str(entry["period_end"]))
        if end > published_at.date():
            rejected["period_after_publication"] += 1
            continue
        value = Decimal(str(entry["value"]))
        concept = str(entry["concept"])
        fid = fact_id_for(
            issuer.issuer_id, taxonomy, concept, unit, start, end, filing.accession, value
        )
        if fid in facts:
            rejected["exact_duplicate"] += 1  # inline XBRL repeats facts across pages
            continue
        facts[fid] = FactRecord(
            fact_id=fid,
            issuer_id=issuer.issuer_id,
            taxonomy=taxonomy,
            concept=concept,
            unit=unit,
            period_start=start,
            period_end=end,
            value=value,
            accession=filing.accession,
            form=ESEF_FORM,
            available_at=published_at,
            artifact_sha256=artifact_sha256,
            locator=_pointer("facts", index),
        )
    return filing, ParseResult(facts=tuple(facts.values()), rejected=rejected)
