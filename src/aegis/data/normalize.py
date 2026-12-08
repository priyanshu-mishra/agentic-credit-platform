"""Parse SEC submissions/companyfacts artifacts into immutable filings and facts.

Pure functions: bytes in, typed records out. No network, no database.
JSON numbers are parsed straight to ``Decimal`` so no float rounding ever occurs.
"""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from aegis.contracts.financial import FactRecord, FilingRecord, IssuerConfig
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
