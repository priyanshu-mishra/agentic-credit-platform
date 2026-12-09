"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export type DirectorySource = "sec_live_index" | "curated_public_index";

export type DiscoverIngestStatus =
  | "previewed"
  | "ingested"
  | "already_tracked"
  | "requires_sec_user_agent"
  | "error";

export interface SecDirectoryEntry {
  ticker: string;
  name: string;
  cik: string;
  exchange: string;
  sector: string;
  already_tracked: boolean;
  source: DirectorySource;
}

interface IssuerSearchResponse {
  query: string;
  source: DirectorySource;
  results: SecDirectoryEntry[];
}

interface DiscoverIngestResponse {
  issuer_id: string;
  cik: string;
  name: string;
  status: DiscoverIngestStatus;
  filings_loaded: number;
  facts_loaded: number;
  message: string;
}

interface IngestFeedback {
  ticker: string;
  issuer_id: string;
  status: DiscoverIngestStatus;
  filings_loaded: number;
  facts_loaded: number;
  message: string;
}

interface IssuerDiscoveryProps {
  trackedTickers?: string[];
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const QUICK_QUERIES = ["AAPL", "MSFT", "JPM", "F", "T"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeSource(value: unknown): DirectorySource {
  return value === "sec_live_index" ? "sec_live_index" : "curated_public_index";
}

function parseSearchResponse(raw: unknown): IssuerSearchResponse | null {
  if (!isRecord(raw) || !Array.isArray(raw.results)) return null;
  const topSource = normalizeSource(raw.source);
  const query = typeof raw.query === "string" ? raw.query : "";
  const results: SecDirectoryEntry[] = [];
  for (const item of raw.results) {
    if (!isRecord(item)) continue;
    const ticker = typeof item.ticker === "string" ? item.ticker : "";
    const name = typeof item.name === "string" ? item.name : "";
    const cik = typeof item.cik === "string" ? item.cik : "";
    if (!ticker || !name) continue;
    results.push({
      ticker,
      name,
      cik,
      exchange: typeof item.exchange === "string" && item.exchange ? item.exchange : "—",
      sector: typeof item.sector === "string" && item.sector ? item.sector : "—",
      already_tracked: item.already_tracked === true,
      source: item.source ? normalizeSource(item.source) : topSource,
    });
  }
  return { query, source: topSource, results };
}

function parseIngestResponse(raw: unknown): DiscoverIngestResponse | null {
  if (!isRecord(raw)) return null;
  const status = raw.status;
  if (
    status !== "previewed" &&
    status !== "ingested" &&
    status !== "already_tracked" &&
    status !== "requires_sec_user_agent" &&
    status !== "error"
  ) {
    return null;
  }
  return {
    issuer_id: typeof raw.issuer_id === "string" ? raw.issuer_id : "",
    cik: typeof raw.cik === "string" ? raw.cik : "",
    name: typeof raw.name === "string" ? raw.name : "",
    status,
    filings_loaded: typeof raw.filings_loaded === "number" ? raw.filings_loaded : 0,
    facts_loaded: typeof raw.facts_loaded === "number" ? raw.facts_loaded : 0,
    message: typeof raw.message === "string" ? raw.message : "Ingestion completed.",
  };
}

function extractErrorMessage(raw: unknown, fallback: string): string {
  if (isRecord(raw)) {
    if (typeof raw.message === "string" && raw.message.trim()) return raw.message;
    if (typeof raw.detail === "string" && raw.detail.trim()) return raw.detail;
  }
  return fallback;
}

function SourceBadge({ source }: { source: DirectorySource }) {
  if (source === "sec_live_index") {
    return (
      <Badge variant="accent" title="Live SEC EDGAR company_tickers.json directory">
        sec_live_index
      </Badge>
    );
  }
  return (
    <Badge variant="indigo" title="Curated offline public company index">
      curated_public_index
    </Badge>
  );
}

export function IssuerDiscovery({ trackedTickers = [] }: IssuerDiscoveryProps) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();

  const [query, setQuery] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [response, setResponse] = React.useState<IssuerSearchResponse | null>(null);
  const [ingestingTicker, setIngestingTicker] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<IngestFeedback | null>(null);
  const [ingestedTickers, setIngestedTickers] = React.useState<string[]>([]);

  const abortRef = React.useRef<AbortController | null>(null);
  const skipDebounceRef = React.useRef(false);

  const trackedSet = React.useMemo(() => {
    const next = new Set<string>();
    for (const ticker of trackedTickers) {
      next.add(ticker.toUpperCase());
    }
    for (const ticker of ingestedTickers) {
      next.add(ticker.toUpperCase());
    }
    return next;
  }, [trackedTickers, ingestedTickers]);

  const runSearch = React.useCallback(async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      abortRef.current?.abort();
      setResponse(null);
      setSearchError(null);
      setSearching(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setSearchError(null);

    try {
      const res = await fetch(`/api/discovery/search?q=${encodeURIComponent(trimmed)}`, {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setSearchError(extractErrorMessage(body, `Discovery search failed (HTTP ${res.status})`));
        setResponse(null);
        return;
      }
      const parsed = parseSearchResponse(body);
      if (!parsed) {
        setSearchError("Unexpected response shape from SEC EDGAR discovery endpoint.");
        setResponse(null);
        return;
      }
      setResponse(parsed);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setSearchError("Unable to reach the SEC EDGAR discovery service.");
      setResponse(null);
    } finally {
      if (abortRef.current === controller) {
        setSearching(false);
      }
    }
  }, []);

  React.useEffect(() => {
    if (skipDebounceRef.current) {
      skipDebounceRef.current = false;
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) {
      abortRef.current?.abort();
      return;
    }
    const timer = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, runSearch]);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    skipDebounceRef.current = true;
    void runSearch(query);
  };

  const handleQuickQuery = (ticker: string) => {
    skipDebounceRef.current = true;
    setQuery(ticker);
    void runSearch(ticker);
  };

  const handleIngest = async (entry: SecDirectoryEntry) => {
    setIngestingTicker(entry.ticker);
    setFeedback(null);

    try {
      const res = await fetch("/api/discovery/ingest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ticker: entry.ticker,
          cik: entry.cik,
          name: entry.name,
        }),
        cache: "no-store",
      });
      const body: unknown = await res.json().catch(() => null);

      if (!res.ok) {
        setFeedback({
          ticker: entry.ticker,
          issuer_id: entry.ticker,
          status: "error",
          filings_loaded: 0,
          facts_loaded: 0,
          message: extractErrorMessage(body, `SEC EDGAR ingestion failed (HTTP ${res.status})`),
        });
        return;
      }

      const parsed = parseIngestResponse(body);
      if (!parsed) {
        setFeedback({
          ticker: entry.ticker,
          issuer_id: entry.ticker,
          status: "error",
          filings_loaded: 0,
          facts_loaded: 0,
          message: "Unexpected response shape from SEC EDGAR ingestion endpoint.",
        });
        return;
      }

      setFeedback({
        ticker: entry.ticker,
        issuer_id: parsed.issuer_id || entry.ticker,
        status: parsed.status,
        filings_loaded: parsed.filings_loaded,
        facts_loaded: parsed.facts_loaded,
        message: parsed.message,
      });

      if (parsed.status === "ingested" || parsed.status === "already_tracked") {
        const trackedId = (parsed.issuer_id || entry.ticker).toUpperCase();
        setIngestedTickers((prev) => (prev.includes(trackedId) ? prev : [...prev, trackedId]));
        setResponse((prev) =>
          prev
            ? {
                ...prev,
                results: prev.results.map((item) =>
                  item.ticker.toUpperCase() === trackedId
                    ? { ...item, already_tracked: true }
                    : item,
                ),
              }
            : prev,
        );
        router.refresh();
      }
    } catch {
      setFeedback({
        ticker: entry.ticker,
        issuer_id: entry.ticker,
        status: "error",
        filings_loaded: 0,
        facts_loaded: 0,
        message: "Network error while contacting SEC EDGAR ingestion service.",
      });
    } finally {
      setIngestingTicker(null);
    }
  };

  return (
    <Card data-testid="issuer-discovery-panel" className="overflow-hidden">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 bg-[#050608]/60">
        <div>
          <p className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#8C8A84]">
            SEC EDGAR Directory
          </p>
          <CardTitle className="mt-0.5">Discover &amp; Preview Public Issuers</CardTitle>
        </div>
        {response ? (
          <div className="flex items-center gap-2">
            <SourceBadge source={response.source} />
            <Badge variant="muted" className="tabular-nums">
              {response.results.length} {response.results.length === 1 ? "match" : "matches"}
            </Badge>
          </div>
        ) : (
          <Badge variant="muted">Live + Curated Index</Badge>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="sec-edgar-discovery-input" className="sr-only">
            Search SEC EDGAR public companies by ticker, name, or CIK
          </label>
          <div className="relative flex-1">
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8A84]"
            >
              <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.4" />
              <path
                d="M10.75 10.75L14 14"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="square"
              />
            </svg>
            <input
              id="sec-edgar-discovery-input"
              type="search"
              value={query}
              onChange={(e) => {
                const nextValue = e.target.value;
                setQuery(nextValue);
                if (!nextValue.trim()) {
                  abortRef.current?.abort();
                  setResponse(null);
                  setSearchError(null);
                  setSearching(false);
                }
              }}
              placeholder="Search SEC EDGAR public companies by ticker, name, or CIK..."
              autoComplete="off"
              spellCheck={false}
              className="h-[34px] w-full rounded-[2px] border border-[rgba(237,234,227,0.2)] bg-[#050608] pl-9 pr-3 text-[13px] text-[#EDEAE3] placeholder:text-[#8C8A84] transition-colors duration-150 focus:border-[#EDEAE3] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" variant="primary" disabled={searching || !query.trim()}>
              {searching ? "Searching…" : "Search"}
            </Button>
            {query ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  skipDebounceRef.current = true;
                  setQuery("");
                  setResponse(null);
                  setSearchError(null);
                  setFeedback(null);
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </form>

        {!response && !searching && !searchError ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-[rgba(237,234,227,0.13)] pt-3">
            <span className="font-readout text-[11px] text-[#8C8A84]">Try:</span>
            {QUICK_QUERIES.map((ticker) => (
              <button
                key={ticker}
                type="button"
                onClick={() => handleQuickQuery(ticker)}
                className="rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#050608] px-2 py-0.5 font-readout text-[11px] text-[#A8A69F] transition-colors duration-150 hover:border-[rgba(237,234,227,0.38)] hover:text-[#EDEAE3]"
              >
                {ticker}
              </button>
            ))}
          </div>
        ) : null}

        {searchError ? (
          <div
            role="alert"
            className="rounded-[2px] border border-[#FF5A45]/40 bg-[#FF5A45]/10 px-3 py-2.5 text-xs text-[#FF8B7B]"
          >
            {searchError}
          </div>
        ) : null}

        {feedback ? (
          <div
            role={feedback.status === "error" ? "alert" : "status"}
            aria-live="polite"
            data-testid="discovery-ingest-status"
            className={
              feedback.status === "ingested" || feedback.status === "already_tracked"
                ? "flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#45E0BC]/35 bg-[#45E0BC]/10 px-3 py-2.5 text-xs text-[#EDEAE3]"
                : feedback.status === "previewed"
                  ? "flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#6C9CFF]/40 bg-[#6C9CFF]/10 px-3 py-2.5 text-xs text-[#EDEAE3]"
                  : feedback.status === "requires_sec_user_agent"
                    ? "flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#FFB020]/35 bg-[#FFB020]/10 px-3 py-2.5 text-xs text-[#FFD17A]"
                    : "flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#FF5A45]/40 bg-[#FF5A45]/10 px-3 py-2.5 text-xs text-[#FF8B7B]"
            }
          >
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-readout font-semibold text-[#EDEAE3]">
                  {feedback.issuer_id}
                </span>
                <Badge
                  variant={
                    feedback.status === "ingested" || feedback.status === "already_tracked"
                      ? "accent"
                      : feedback.status === "previewed"
                        ? "indigo"
                        : feedback.status === "requires_sec_user_agent"
                          ? "warning"
                          : "danger"
                  }
                >
                  {feedback.status}
                </Badge>
                {feedback.status === "ingested" || feedback.status === "previewed" ? (
                  <span className="font-readout text-[11px] tabular-nums text-[#A8A69F]">
                    {feedback.filings_loaded} filings · {feedback.facts_loaded} facts
                  </span>
                ) : null}
              </div>
              <p className="text-[12px] leading-relaxed">{feedback.message}</p>
            </div>
            {feedback.status === "ingested" || feedback.status === "already_tracked" ? (
              <Link
                href={`/issuers/${feedback.issuer_id}`}
                className="font-readout text-[11px] font-medium text-[#45E0BC] underline-offset-4 hover:underline"
              >
                Open {feedback.issuer_id} →
              </Link>
            ) : null}
          </div>
        ) : null}

        {response ? (
          <motion.div
            key={`${response.query}-${response.results.length}`}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: EASE_OUT }}
          >
            {response.results.length === 0 ? (
              <p className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] px-3 py-4 text-xs text-[#A8A69F]">
                No public SEC EDGAR companies matched{" "}
                <span className="font-readout text-[#EDEAE3]">&ldquo;{response.query}&rdquo;</span>.
              </p>
            ) : (
              <Table aria-label="SEC EDGAR discovery results">
                <THead>
                  <TR>
                    <TH>Ticker</TH>
                    <TH>Company Name</TH>
                    <TH>CIK</TH>
                    <TH>Exchange</TH>
                    <TH>Sector</TH>
                    <TH>Source</TH>
                    <TH className="text-right">Status / Action</TH>
                  </TR>
                </THead>
                <TBody>
                  {response.results.map((entry) => {
                    const isTracked =
                      entry.already_tracked || trackedSet.has(entry.ticker.toUpperCase());
                    const isIngesting = ingestingTicker === entry.ticker;

                    return (
                      <TR key={`${entry.ticker}-${entry.cik}`}>
                        <TD className="font-readout font-semibold text-[#EDEAE3]">
                          {isTracked ? (
                            <Link
                              href={`/issuers/${entry.ticker}`}
                              className="text-[#45E0BC] underline-offset-4 transition-colors hover:underline"
                            >
                              {entry.ticker}
                            </Link>
                          ) : (
                            entry.ticker
                          )}
                        </TD>
                        <TD className="text-[#EDEAE3]">{entry.name}</TD>
                        <TD className="font-readout tabular-nums text-[#A8A69F]">
                          {entry.cik.padStart(10, "0")}
                        </TD>
                        <TD className="font-readout text-[#A8A69F]">{entry.exchange}</TD>
                        <TD className="text-[#A8A69F]">{entry.sector}</TD>
                        <TD>
                          <SourceBadge source={entry.source} />
                        </TD>
                        <TD className="text-right">
                          {isTracked ? (
                            <Link
                              href={`/issuers/${entry.ticker}`}
                              className="inline-flex h-7 items-center gap-1 rounded-[2px] border border-[#45E0BC]/35 bg-[#45E0BC]/10 px-2.5 font-readout text-[11px] font-medium text-[#45E0BC] transition-colors duration-150 hover:border-[#45E0BC]/65 hover:bg-[#45E0BC]/15"
                            >
                              Tracked
                            </Link>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={ingestingTicker !== null}
                              onClick={() => void handleIngest(entry)}
                            >
                              {isIngesting ? "Fetching preview…" : "Preview SEC data"}
                            </Button>
                          )}
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            )}
          </motion.div>
        ) : null}
      </CardContent>
    </Card>
  );
}
