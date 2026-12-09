"""Public SEC EDGAR issuer directory search and safe opt-in ingestion."""

from __future__ import annotations

import json
import time
from collections.abc import Collection
from dataclasses import dataclass

import httpx

from aegis.config import Settings
from aegis.contracts.discovery import (
    DirectorySource,
    DiscoverIngestRequest,
    DiscoverIngestResponse,
    IssuerSearchResponse,
    SecDirectoryEntry,
)
from aegis.data.mapping import load_issuers
from aegis.data.sources.sec import (
    InvalidUserAgentError,
    SecClient,
    SecClientError,
    SecHttpError,
    companyfacts_url,
    submissions_url,
)

SEC_COMPANY_TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
MAX_SEARCH_RESULTS = 15
_LIVE_CACHE_TTL_SECONDS = 3600.0
_LIVE_TIMEOUT_SECONDS = 10.0

CURATED_PUBLIC_ISSUERS: tuple[SecDirectoryEntry, ...] = (
    SecDirectoryEntry(
        ticker="AAPL",
        name="Apple Inc.",
        cik="0000320193",
        exchange="NASDAQ",
        sector="Technology",
    ),
    SecDirectoryEntry(
        ticker="MSFT",
        name="Microsoft Corporation",
        cik="0000789019",
        exchange="NASDAQ",
        sector="Technology",
    ),
    SecDirectoryEntry(
        ticker="AMZN",
        name="Amazon.com, Inc.",
        cik="0001018724",
        exchange="NASDAQ",
        sector="Consumer Discretionary",
    ),
    SecDirectoryEntry(
        ticker="GOOGL",
        name="Alphabet Inc.",
        cik="0001652044",
        exchange="NASDAQ",
        sector="Communication Services",
    ),
    SecDirectoryEntry(
        ticker="META",
        name="Meta Platforms, Inc.",
        cik="0001326801",
        exchange="NASDAQ",
        sector="Communication Services",
    ),
    SecDirectoryEntry(
        ticker="NVDA",
        name="NVIDIA Corporation",
        cik="0001045810",
        exchange="NASDAQ",
        sector="Technology",
    ),
    SecDirectoryEntry(
        ticker="JPM",
        name="JPMorgan Chase & Co.",
        cik="0000019617",
        exchange="NYSE",
        sector="Financials",
    ),
    SecDirectoryEntry(
        ticker="BAC",
        name="Bank of America Corporation",
        cik="0000070858",
        exchange="NYSE",
        sector="Financials",
    ),
    SecDirectoryEntry(
        ticker="XOM",
        name="Exxon Mobil Corporation",
        cik="0000034088",
        exchange="NYSE",
        sector="Energy",
    ),
    SecDirectoryEntry(
        ticker="CVX",
        name="Chevron Corporation",
        cik="0000093410",
        exchange="NYSE",
        sector="Energy",
    ),
    SecDirectoryEntry(
        ticker="PG",
        name="Procter & Gamble Co.",
        cik="0000080424",
        exchange="NYSE",
        sector="Consumer Staples",
    ),
    SecDirectoryEntry(
        ticker="KO",
        name="Coca-Cola Company",
        cik="0000021344",
        exchange="NYSE",
        sector="Consumer Staples",
    ),
    SecDirectoryEntry(
        ticker="PEP",
        name="PepsiCo, Inc.",
        cik="0000077476",
        exchange="NASDAQ",
        sector="Consumer Staples",
    ),
    SecDirectoryEntry(
        ticker="JNJ",
        name="Johnson & Johnson",
        cik="0000200406",
        exchange="NYSE",
        sector="Health Care",
    ),
    SecDirectoryEntry(
        ticker="UNH",
        name="UnitedHealth Group Incorporated",
        cik="0000731766",
        exchange="NYSE",
        sector="Health Care",
    ),
    SecDirectoryEntry(
        ticker="HD",
        name="Home Depot, Inc.",
        cik="0000354950",
        exchange="NYSE",
        sector="Consumer Discretionary",
    ),
    SecDirectoryEntry(
        ticker="WMT",
        name="Walmart Inc.",
        cik="0000104169",
        exchange="NYSE",
        sector="Consumer Staples",
    ),
    SecDirectoryEntry(
        ticker="DIS",
        name="Walt Disney Company",
        cik="0001744489",
        exchange="NYSE",
        sector="Communication Services",
    ),
    SecDirectoryEntry(
        ticker="NFLX",
        name="Netflix, Inc.",
        cik="0001065280",
        exchange="NASDAQ",
        sector="Communication Services",
    ),
    SecDirectoryEntry(
        ticker="ORCL",
        name="Oracle Corporation",
        cik="0001341439",
        exchange="NYSE",
        sector="Technology",
    ),
    SecDirectoryEntry(
        ticker="IBM",
        name="International Business Machines Corporation",
        cik="0000051143",
        exchange="NYSE",
        sector="Technology",
    ),
    SecDirectoryEntry(
        ticker="CSCO",
        name="Cisco Systems, Inc.",
        cik="0000858877",
        exchange="NASDAQ",
        sector="Technology",
    ),
    SecDirectoryEntry(
        ticker="BA",
        name="Boeing Company",
        cik="0000012927",
        exchange="NYSE",
        sector="Industrials",
    ),
    SecDirectoryEntry(
        ticker="CAT",
        name="Caterpillar Inc.",
        cik="0000018230",
        exchange="NYSE",
        sector="Industrials",
    ),
    SecDirectoryEntry(
        ticker="DE",
        name="Deere & Company",
        cik="0000315189",
        exchange="NYSE",
        sector="Industrials",
    ),
)

_CURATED_BY_TICKER: dict[str, SecDirectoryEntry] = {
    entry.ticker: entry for entry in CURATED_PUBLIC_ISSUERS
}


@dataclass
class _LiveIndexCache:
    entries: tuple[SecDirectoryEntry, ...] | None = None
    fetched_at: float = 0.0


_LIVE_CACHE = _LiveIndexCache()


def clear_live_index_cache() -> None:
    """Reset the in-memory SEC EDGAR live ticker directory cache."""
    _LIVE_CACHE.entries = None
    _LIVE_CACHE.fetched_at = 0.0


def _normalize_cik(raw: str | int) -> str | None:
    digits = str(raw).strip()
    if not digits or not digits.isdigit() or len(digits) > 10:
        return None
    return digits.zfill(10)


def _parse_sec_company_tickers(raw: bytes) -> tuple[SecDirectoryEntry, ...]:
    payload = json.loads(raw)
    if not isinstance(payload, dict):
        raise ValueError("company_tickers.json must be a JSON object")
    entries: list[SecDirectoryEntry] = []
    seen: set[tuple[str, str]] = set()
    for item in payload.values():
        if not isinstance(item, dict):
            continue
        raw_ticker = item.get("ticker")
        raw_name = item.get("title")
        raw_cik = item.get("cik_str")
        if not isinstance(raw_ticker, str) or not isinstance(raw_name, str):
            continue
        if not isinstance(raw_cik, (int, str)):
            continue
        ticker = raw_ticker.strip().upper()
        name = raw_name.strip()
        cik = _normalize_cik(raw_cik)
        if not ticker or not name or cik is None:
            continue
        key = (ticker, cik)
        if key in seen:
            continue
        seen.add(key)
        curated = _CURATED_BY_TICKER.get(ticker)
        entries.append(
            SecDirectoryEntry(
                ticker=ticker,
                name=name,
                cik=cik,
                exchange=curated.exchange if curated is not None else "US",
                sector=curated.sector if curated is not None else "Public Equity",
                already_tracked=False,
                source="sec_live_index",
            )
        )
    if not entries:
        raise ValueError("company_tickers.json contained no valid entries")
    return tuple(entries)


def _fetch_live_index(
    user_agent: str,
    *,
    transport: httpx.BaseTransport | None = None,
) -> tuple[SecDirectoryEntry, ...] | None:
    now = time.monotonic()
    if (
        transport is None
        and _LIVE_CACHE.entries is not None
        and (now - _LIVE_CACHE.fetched_at) < _LIVE_CACHE_TTL_SECONDS
    ):
        return _LIVE_CACHE.entries
    try:
        with SecClient(
            user_agent,
            transport=transport,
            max_retries=1,
            timeout_seconds=_LIVE_TIMEOUT_SECONDS,
        ) as client:
            raw = client.get(SEC_COMPANY_TICKERS_URL)
        entries = _parse_sec_company_tickers(raw)
    except (SecClientError, ValueError, OSError):
        return None
    if transport is None:
        _LIVE_CACHE.entries = entries
        _LIVE_CACHE.fetched_at = now
    return entries


def _normalize_tracked_sets(tracked_ids: Collection[str]) -> tuple[set[str], set[str]]:
    tickers: set[str] = set()
    ciks: set[str] = set()
    for raw in tracked_ids:
        cleaned = raw.strip()
        if not cleaned:
            continue
        tickers.add(cleaned.upper())
        cik = _normalize_cik(cleaned)
        if cik is not None:
            ciks.add(cik)
    return tickers, ciks


def _match_rank(entry: SecDirectoryEntry, query: str) -> int | None:
    q_upper = query.upper()
    name_upper = entry.name.upper()
    if entry.ticker == q_upper:
        return 0
    if query.isdigit():
        q_padded = query.zfill(10)
        q_stripped = query.lstrip("0") or "0"
        if entry.cik == q_padded or entry.cik.lstrip("0") == q_stripped:
            return 1
    if entry.ticker.startswith(q_upper):
        return 2
    if name_upper.startswith(q_upper):
        return 3
    if q_upper in name_upper:
        return 4
    if q_upper in entry.ticker:
        return 5
    if query.isdigit() and query in entry.cik:
        return 6
    if q_upper in entry.sector.upper():
        return 7
    return None


def search_sec_directory(
    query: str,
    tracked_ids: Collection[str],
    settings: Settings,
    *,
    live: bool | None = None,
    transport: httpx.BaseTransport | None = None,
) -> IssuerSearchResponse:
    """Search public SEC EDGAR issuers by ticker, company name, or CIK.

    Uses the offline curated index in fixture/test mode (zero network calls). When
    ``settings.sec_user_agent`` is configured and ``live`` is enabled (or ``settings.mode``
    is ``"live"``), fetches and caches SEC EDGAR's ``company_tickers.json`` with graceful
    fallback to the curated index on any network or parse failure.
    """
    cleaned_query = query.strip()
    user_agent = (settings.sec_user_agent or "").strip()
    use_live = (
        bool(user_agent)
        if live is True
        else (False if live is False else (settings.mode == "live" and bool(user_agent)))
    )

    entries: tuple[SecDirectoryEntry, ...] = CURATED_PUBLIC_ISSUERS
    source: DirectorySource = "curated_public_index"
    if use_live:
        live_entries = _fetch_live_index(user_agent, transport=transport)
        if live_entries is not None:
            entries = live_entries
            source = "sec_live_index"

    tracked_tickers, tracked_ciks = _normalize_tracked_sets(tracked_ids)

    if not cleaned_query:
        selected = entries[:MAX_SEARCH_RESULTS]
    else:
        ranked: list[tuple[int, str, SecDirectoryEntry]] = []
        for entry in entries:
            rank = _match_rank(entry, cleaned_query)
            if rank is not None:
                ranked.append((rank, entry.ticker, entry))
        ranked.sort(key=lambda item: (item[0], item[1]))
        selected = tuple(item[2] for item in ranked[:MAX_SEARCH_RESULTS])

    results = tuple(
        SecDirectoryEntry(
            ticker=entry.ticker,
            name=entry.name,
            cik=entry.cik,
            exchange=entry.exchange,
            sector=entry.sector,
            already_tracked=(entry.ticker in tracked_tickers or entry.cik in tracked_ciks),
            source=source,
        )
        for entry in selected
    )
    return IssuerSearchResponse(query=cleaned_query, source=source, results=results)


def _count_recent_filings(submissions_doc: object) -> int:
    if not isinstance(submissions_doc, dict):
        return 0
    filings = submissions_doc.get("filings")
    if not isinstance(filings, dict):
        return 0
    recent = filings.get("recent")
    if not isinstance(recent, dict):
        return 0
    accessions = recent.get("accessionNumber")
    if isinstance(accessions, list):
        return len(accessions)
    forms = recent.get("form")
    if isinstance(forms, list):
        return len(forms)
    return 0


def _count_company_facts(companyfacts_doc: object) -> int:
    if not isinstance(companyfacts_doc, dict):
        return 0
    facts_root = companyfacts_doc.get("facts")
    if not isinstance(facts_root, dict):
        return 0
    total = 0
    for concepts in facts_root.values():
        if not isinstance(concepts, dict):
            continue
        for concept_body in concepts.values():
            if not isinstance(concept_body, dict):
                continue
            units = concept_body.get("units")
            if not isinstance(units, dict):
                continue
            for observations in units.values():
                if isinstance(observations, list):
                    total += len(observations)
    return total


def _is_already_tracked(
    ticker: str,
    cik: str,
    tracked_ids: Collection[str] | None,
) -> bool:
    for issuer in load_issuers():
        if issuer.issuer_id.upper() == ticker:
            return True
        if issuer.cik is not None and issuer.cik == cik:
            return True
    if tracked_ids is not None:
        tracked_tickers, tracked_ciks = _normalize_tracked_sets(tracked_ids)
        if ticker in tracked_tickers or cik in tracked_ciks:
            return True
    return False


def ingest_discovered_issuer(
    req: DiscoverIngestRequest,
    settings: Settings,
    *,
    tracked_ids: Collection[str] | None = None,
    transport: httpx.BaseTransport | None = None,
) -> DiscoverIngestResponse:
    """Safely opt-in ingest a discovered SEC EDGAR issuer.

    Fails closed when ``settings.sec_user_agent`` is unset or invalid, avoids duplicate
    ingest for already-tracked issuers, and never leaks raw exceptions or credentials.
    """
    ticker = req.ticker.strip().upper()
    cik = req.cik.strip().zfill(10)
    name = req.name.strip()

    if _is_already_tracked(ticker, cik, tracked_ids):
        return DiscoverIngestResponse(
            issuer_id=ticker,
            cik=cik,
            name=name,
            status="already_tracked",
            filings_loaded=0,
            facts_loaded=0,
            message=f"{ticker} (CIK {cik}) is already tracked in the issuer universe.",
        )

    user_agent = (settings.sec_user_agent or "").strip()
    if not user_agent:
        return DiscoverIngestResponse(
            issuer_id=ticker,
            cik=cik,
            name=name,
            status="requires_sec_user_agent",
            filings_loaded=0,
            facts_loaded=0,
            message=(
                "Live SEC EDGAR ingest requires AEGIS_SEC_USER_AGENT "
                "(e.g. 'OrgName contact@domain.tld')."
            ),
        )

    try:
        client = SecClient(
            user_agent,
            transport=transport,
            max_retries=2,
            timeout_seconds=_LIVE_TIMEOUT_SECONDS,
        )
    except InvalidUserAgentError:
        return DiscoverIngestResponse(
            issuer_id=ticker,
            cik=cik,
            name=name,
            status="requires_sec_user_agent",
            filings_loaded=0,
            facts_loaded=0,
            message=(
                "AEGIS_SEC_USER_AGENT must follow SEC fair-access format: 'Name email@domain.tld'."
            ),
        )

    try:
        with client:
            submissions_raw = client.get(submissions_url(cik))
            companyfacts_raw = client.get(companyfacts_url(cik))
        submissions_doc = json.loads(submissions_raw)
        companyfacts_doc = json.loads(companyfacts_raw)
    except SecHttpError as exc:
        detail = (
            f"SEC EDGAR returned HTTP {exc.status} for CIK {cik}."
            if exc.status is not None
            else f"SEC EDGAR request failed for CIK {cik}."
        )
        return DiscoverIngestResponse(
            issuer_id=ticker,
            cik=cik,
            name=name,
            status="error",
            filings_loaded=0,
            facts_loaded=0,
            message=detail,
        )
    except (SecClientError, ValueError, OSError):
        return DiscoverIngestResponse(
            issuer_id=ticker,
            cik=cik,
            name=name,
            status="error",
            filings_loaded=0,
            facts_loaded=0,
            message=f"Unable to fetch or parse SEC EDGAR filings for CIK {cik}.",
        )

    resolved_name = name
    if isinstance(submissions_doc, dict):
        sec_name = submissions_doc.get("name")
        if isinstance(sec_name, str) and sec_name.strip():
            resolved_name = sec_name.strip()

    filings_loaded = _count_recent_filings(submissions_doc)
    facts_loaded = _count_company_facts(companyfacts_doc)

    return DiscoverIngestResponse(
        issuer_id=ticker,
        cik=cik,
        name=resolved_name,
        status="previewed",
        filings_loaded=filings_loaded,
        facts_loaded=facts_loaded,
        message=(
            f"Previewed {filings_loaded} SEC filings and {facts_loaded} XBRL facts "
            f"for {ticker} (CIK {cik}). Not persisted to PostgreSQL; run "
            "'aegis ingest sec' and 'aegis load' to store."
        ),
    )
