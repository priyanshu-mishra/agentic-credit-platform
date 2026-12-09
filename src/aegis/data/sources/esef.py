"""ESEF (inline XBRL) annual report package: validation and fact extraction.

Owner-run only. Arelle (``arelle-release``, Apache-2.0) is an optional dependency imported
lazily inside :func:`extract_facts`; CI and the runtime never need it. All filtering,
serialisation and validation logic is pure (plain dataclasses/dicts) so it is unit-testable
without Arelle. Only :func:`_load_raw_facts` touches Arelle.

Output is the canonical ``aegis-esef-facts/1`` JSON (see docs/blueprints): only
non-dimensional, non-nil, numeric facts with a single iso4217 unit, lexical period dates, a
checked LEI, deterministic ordering and dumping (same package -> same sha256).

Note: Arelle resolves the IFRS/ESMA taxonomy from the package or, if absent, from the web
cache. That fetch is Arelle's own, owner-initiated and is not exposed to any agent tool.
"""

from __future__ import annotations

import hashlib
import importlib
import importlib.metadata
import json
import re
import stat
import zipfile
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path, PurePosixPath
from typing import Any

from aegis.contracts.financial import IssuerConfig

SCHEMA = "aegis-esef-facts/1"
LEI_SCHEME = "http://standards.iso.org/iso/17442"
ISO4217_NS = "http://www.xbrl.org/2003/iso4217"
EXTRACTOR_NAME = "arelle-release"

MAX_UNCOMPRESSED_BYTES = 500 * 1024 * 1024
MAX_MEMBERS = 20_000

_ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_CCY = re.compile(r"^[A-Z]{3}$")
_REPORT_SUFFIXES = (".xhtml", ".html")
_MARKERS = ("reportPackage.json", "taxonomyPackage.xml")


class EsefError(Exception):
    """Base class for ESEF adapter failures (all fail closed)."""


class EsefUnavailableError(EsefError):
    """Arelle is not installed."""


class EsefPackageError(EsefError):
    """The package is not an acceptable ESEF report package."""


class EsefExtractionError(EsefError):
    """Facts could not be extracted or failed a fail-closed check."""


@dataclass(frozen=True)
class PackageInfo:
    report_members: tuple[str, ...]
    member_count: int
    total_uncompressed: int


@dataclass(frozen=True)
class RawFact:
    """One XBRL fact as read from Arelle, before any filtering. Plain data, no Arelle types."""

    locator: str
    concept: str
    namespace: str
    prefix: str
    is_numeric: bool
    is_nil: bool
    has_dimensions: bool
    unit_numerators: tuple[tuple[str, str], ...]  # (namespace, local name)
    unit_denominators: tuple[tuple[str, str], ...]
    period_kind: str  # "instant" | "duration" | "forever"
    period_start: str | None  # lexical xbrli:startDate
    period_end: str | None  # lexical xbrli:endDate or xbrli:instant
    value: Decimal | None
    decimals: str | None


# --------------------------------------------------------------------------- package validation


def _unsafe_name(name: str) -> bool:
    if not name or name.startswith(("/", "\\")) or "\\" in name or "\x00" in name:
        return True
    parts = name.split("/")
    if any(part == ".." for part in parts):
        return True
    return bool(re.match(r"^[A-Za-z]:", name))


def _under(name: str, directory: str, *, suffixes: Sequence[str] | None = None) -> bool:
    """True if ``name`` is ``[<top>/]<directory>/<file>`` (at most one wrapper folder)."""
    parts = PurePosixPath(name).parts
    if len(parts) < 2 or len(parts) > 3 or parts[-2] != directory:
        return False
    if len(parts) == 3 and parts[0] in ("META-INF", "reports"):
        return False
    if suffixes is not None:
        return parts[-1].lower().endswith(tuple(suffixes))
    return True


def validate_package(
    path: Path,
    *,
    max_uncompressed: int = MAX_UNCOMPRESSED_BYTES,
    max_members: int = MAX_MEMBERS,
) -> PackageInfo:
    """Check a zip is a safe ESEF report package. Raises :class:`EsefPackageError`."""
    try:
        archive = zipfile.ZipFile(path)
    except (zipfile.BadZipFile, OSError) as exc:
        raise EsefPackageError(f"not a readable zip file: {path.name}: {exc}") from exc
    with archive:
        infos = archive.infolist()
        if len(infos) > max_members:
            raise EsefPackageError(f"too many members ({len(infos)} > {max_members})")
        total = sum(info.file_size for info in infos)
        if total > max_uncompressed:
            raise EsefPackageError(
                f"uncompressed size {total} exceeds limit {max_uncompressed} (zip bomb guard)"
            )
        for info in infos:
            if _unsafe_name(info.filename):
                raise EsefPackageError(f"unsafe member path: {info.filename!r}")
            mode = info.external_attr >> 16
            if stat.S_ISLNK(mode):
                raise EsefPackageError(f"symlink member not allowed: {info.filename!r}")
        names = [info.filename for info in infos if not info.is_dir()]
    has_marker = any(_under(name, "META-INF") and name.endswith(_MARKERS) for name in names)
    if not has_marker:
        raise EsefPackageError(
            "missing META-INF/reportPackage.json or META-INF/taxonomyPackage.xml"
        )
    reports = tuple(sorted(n for n in names if _under(n, "reports", suffixes=_REPORT_SUFFIXES)))
    if not reports:
        raise EsefPackageError("no reports/*.xhtml or reports/*.html member")
    return PackageInfo(report_members=reports, member_count=len(infos), total_uncompressed=total)


# --------------------------------------------------------------------------- pure functions


def lexical_date(text: str | None, *, what: str = "date") -> str:
    """Return a strict YYYY-MM-DD lexical date; any time part or junk is rejected."""
    value = (text or "").strip()
    if not _ISO_DATE.match(value):
        raise EsefExtractionError(f"{what} {text!r} is not a plain YYYY-MM-DD date")
    try:
        date.fromisoformat(value)
    except ValueError as exc:
        raise EsefExtractionError(f"{what} {text!r} is not a valid date") from exc
    return value


def plain_decimal(value: Decimal) -> str:
    """Decimal as a plain string (no exponent); zero is always ``"0"``."""
    if not value.is_finite():
        raise EsefExtractionError(f"non-finite numeric value {value!r}")
    if value == 0:
        return "0"
    return format(value, "f")


def check_lei(identifiers: Iterable[tuple[str, str]], lei: str) -> None:
    """Every context entity identifier must be the configured LEI (fail closed)."""
    seen = set(identifiers)
    if not seen:
        raise EsefExtractionError("no context entity identifiers found; cannot verify LEI")
    for scheme, value in sorted(seen):
        if scheme != LEI_SCHEME or value != lei:
            raise EsefExtractionError(
                f"entity identifier ({scheme!r}, {value!r}) does not match configured LEI "
                f"{lei} with scheme {LEI_SCHEME}"
            )


def _currency(fact: RawFact) -> str | None:
    if len(fact.unit_numerators) != 1 or fact.unit_denominators:
        return None
    namespace, code = fact.unit_numerators[0]
    if namespace != ISO4217_NS or not _CCY.match(code):
        return None
    return code


def filter_facts(
    raw_facts: Iterable[RawFact],
) -> tuple[list[dict[str, str | None]], dict[str, int]]:
    """Keep non-dimensional, non-nil, numeric, single-iso4217-unit facts.

    Exclusion precedence (each fact counted once): non_numeric, nil, dimensional, non_monetary.
    """
    excluded = {"dimensional": 0, "non_numeric": 0, "nil": 0, "non_monetary": 0}
    kept: list[dict[str, str | None]] = []
    for fact in raw_facts:
        if not fact.is_numeric:
            excluded["non_numeric"] += 1
            continue
        if fact.is_nil:
            excluded["nil"] += 1
            continue
        if fact.has_dimensions:
            excluded["dimensional"] += 1
            continue
        currency = _currency(fact)
        if currency is None:
            excluded["non_monetary"] += 1
            continue
        if fact.value is None:
            raise EsefExtractionError(f"numeric fact {fact.locator} has no value")
        if fact.period_kind == "instant":
            start: str | None = None
            end = lexical_date(fact.period_end, what=f"instant of {fact.locator}")
        elif fact.period_kind == "duration":
            start = lexical_date(fact.period_start, what=f"startDate of {fact.locator}")
            end = lexical_date(fact.period_end, what=f"endDate of {fact.locator}")
        else:
            raise EsefExtractionError(
                f"unsupported period kind {fact.period_kind!r} on fact {fact.locator}"
            )
        kept.append(
            {
                "locator": fact.locator,
                "concept": fact.concept,
                "namespace": fact.namespace,
                "prefix": fact.prefix,
                "unit": currency,
                "period_start": start,
                "period_end": end,
                "value": plain_decimal(fact.value),
                "decimals": fact.decimals,
            }
        )
    kept.sort(
        key=lambda f: (
            f["prefix"] or "",
            f["concept"] or "",
            f["period_start"] or "",
            f["period_end"] or "",
            f["unit"] or "",
            f["locator"] or "",
        )
    )
    return kept, excluded


def infer_fiscal_year_end(facts: Sequence[dict[str, str | None]]) -> str:
    """Latest period_end among duration facts spanning roughly one year (350-380 days)."""
    candidates: list[str] = []
    for fact in facts:
        start, end = fact["period_start"], fact["period_end"]
        if start is None or end is None:
            continue
        days = (date.fromisoformat(end) - date.fromisoformat(start)).days
        if 350 <= days <= 380:
            candidates.append(end)
    if not candidates:
        raise EsefExtractionError(
            "cannot infer fiscal year end (no ~1 year duration facts); pass fiscal_year_end"
        )
    return max(candidates)


def _require_aware(value: datetime, name: str) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise EsefExtractionError(f"{name} must be timezone-aware")
    return value.astimezone(UTC)


def serialise_facts(
    raw_facts: Iterable[RawFact],
    entity_identifiers: Iterable[tuple[str, str]],
    *,
    issuer_id: str,
    lei: str,
    published_at: datetime,
    source_url: str,
    package_sha256: str,
    package_name: str,
    report_entry: str,
    extractor_version: str,
    fiscal_year_end: str | None = None,
) -> bytes:
    """Validate and emit the canonical esef_facts JSON bytes (pure; no Arelle)."""
    if not source_url.startswith("https://"):
        raise EsefExtractionError("source_url must be https")
    published = _require_aware(published_at, "published_at")
    check_lei(entity_identifiers, lei)
    facts, excluded = filter_facts(raw_facts)
    if not facts:
        raise EsefExtractionError("no usable facts extracted")
    year_end = (
        lexical_date(fiscal_year_end, what="fiscal_year_end")
        if fiscal_year_end is not None
        else infer_fiscal_year_end(facts)
    )
    payload: dict[str, Any] = {
        "schema": SCHEMA,
        "issuer_id": issuer_id,
        "lei": lei,
        "fiscal_year_end": year_end,
        "published_at": published.isoformat(),
        "source_url": source_url,
        "package_sha256": package_sha256,
        "package_name": package_name,
        "report_entry": report_entry,
        "extractor": {"name": EXTRACTOR_NAME, "version": extractor_version},
        "excluded": excluded,
        "facts": facts,
    }
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
        "utf-8"
    )


# --------------------------------------------------------------------------- Arelle (thin)


def _import_arelle() -> tuple[Any, Any, Any, str]:
    """Lazy import: (Cntlr module, FileSource module, XmlUtil module, arelle-release version)."""
    try:
        cntlr = importlib.import_module("arelle.Cntlr")
        file_source = importlib.import_module("arelle.FileSource")
        xml_util = importlib.import_module("arelle.XmlUtil")
        arelle_version = importlib.metadata.version("arelle-release")
    except (ImportError, importlib.metadata.PackageNotFoundError) as exc:
        raise EsefUnavailableError(
            "Arelle is not installed; run `uv sync --extra esef` (owner-run ESEF ingest only)"
        ) from exc
    return cntlr, file_source, xml_util, arelle_version


def _lexical_period(context: Any, xml_util: Any) -> tuple[str, str | None, str | None]:
    """Lexical period text straight from the xbrli:period element (not Arelle datetimes)."""
    ns = "http://www.xbrl.org/2003/instance"
    period = xml_util.child(context, ns, "period")
    if period is None:
        raise EsefExtractionError(f"context {context.id} has no period")

    def text(local: str) -> str | None:
        element = xml_util.child(period, ns, local)
        return None if element is None else (element.text or "")

    if xml_util.child(period, ns, "instant") is not None:
        return "instant", None, text("instant")
    if xml_util.child(period, ns, "forever") is not None:
        return "forever", None, None
    return "duration", text("startDate"), text("endDate")


def _load_raw_facts(
    package_path: Path, report_member: str
) -> tuple[list[RawFact], list[tuple[str, str]], str]:
    """Load the inline XBRL report via Arelle; return plain data. The only Arelle-touching code."""
    cntlr_mod, file_source_mod, xml_util, version = _import_arelle()
    cntlr = cntlr_mod.Cntlr(logFileName="logToBuffer")
    model_xbrl = None
    try:
        source = file_source_mod.openFileSource(f"{package_path}/{report_member}", cntlr)
        model_xbrl = cntlr.modelManager.load(source)
        if model_xbrl is None or model_xbrl.modelDocument is None:
            raise EsefExtractionError("Arelle could not load the report document")
        fatal = [
            str(e) for e in model_xbrl.errors if "IOerror" in str(e) or "FileNotFound" in str(e)
        ]
        if fatal:
            raise EsefExtractionError(f"Arelle load errors (taxonomy unreachable?): {fatal[:3]}")
        identifiers = sorted(
            {
                (str(c.entityIdentifier[0]), str(c.entityIdentifier[1]))
                for c in model_xbrl.contexts.values()
            }
        )
        raw: list[RawFact] = []
        for index, fact in enumerate(model_xbrl.facts):
            context = fact.context
            if context is None:  # tuples and similar
                continue
            qname = fact.qname
            kind, start, end = _lexical_period(context, xml_util)
            unit = fact.unit
            numerators: tuple[tuple[str, str], ...] = ()
            denominators: tuple[tuple[str, str], ...] = ()
            if unit is not None:
                num, den = unit.measures
                numerators = tuple((q.namespaceURI, q.localName) for q in num)
                denominators = tuple((q.namespaceURI, q.localName) for q in den)
            value = fact.xValue if fact.isNumeric and not fact.isNil else None
            raw.append(
                RawFact(
                    locator=f"id:{fact.id}" if fact.id else f"idx:{index}",
                    concept=qname.localName,
                    namespace=qname.namespaceURI,
                    prefix=qname.prefix or "",
                    is_numeric=bool(fact.isNumeric),
                    is_nil=bool(fact.isNil),
                    has_dimensions=bool(
                        context.qnameDims or context.hasSegment or context.hasScenario
                    ),
                    unit_numerators=numerators,
                    unit_denominators=denominators,
                    period_kind=kind,
                    period_start=start,
                    period_end=end,
                    value=value if isinstance(value, Decimal) else None,
                    decimals=fact.decimals if fact.isNumeric else None,
                )
            )
        return raw, identifiers, version
    finally:
        if model_xbrl is not None:
            model_xbrl.close()
        cntlr.close()


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def extract_facts(
    package_path: Path,
    *,
    issuer: IssuerConfig,
    published_at: datetime,
    source_url: str,
    fiscal_year_end: str | None = None,
) -> bytes:
    """Extract canonical esef_facts JSON bytes from an ESEF report package zip."""
    _import_arelle()  # fail early with the install hint, before touching the file
    if issuer.lei is None:
        raise EsefExtractionError(f"issuer {issuer.issuer_id} has no LEI configured")
    info = validate_package(package_path)
    if len(info.report_members) != 1:
        raise EsefPackageError(
            f"expected exactly one report document, found {len(info.report_members)}: "
            f"{list(info.report_members)}"
        )
    report_entry = info.report_members[0]
    raw_facts, identifiers, version = _load_raw_facts(package_path, report_entry)
    return serialise_facts(
        raw_facts,
        identifiers,
        issuer_id=issuer.issuer_id,
        lei=issuer.lei,
        published_at=published_at,
        source_url=source_url,
        package_sha256=_sha256_file(package_path),
        package_name=package_path.name,
        report_entry=report_entry,
        extractor_version=version,
        fiscal_year_end=fiscal_year_end,
    )
