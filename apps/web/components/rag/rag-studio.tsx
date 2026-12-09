"use client";

import { useState } from "react";
import { useDevMode } from "@/components/shell/dev-mode-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtMs, fmtTime } from "@/lib/format";

export type RagSourceType = "filing" | "memo" | "covenant" | "transcript" | "note";
export type RagWorkflowType = "credit_qa" | "covenant_risk" | "earnings_diff";

export type RagDocumentSummary = {
  doc_id: string;
  title: string;
  source_type: string;
  issuer_id: string | null;
  chunk_count: number;
  char_count: number;
  created_at: string;
  preloaded: boolean;
};

export type RagAgentStep = {
  agent: string;
  status: "ok" | "fallback";
  duration_ms: number;
  summary: string;
};

export type RagCitation = {
  chunk_id: string;
  doc_id: string;
  doc_title: string;
  score: number;
  excerpt: string;
};

export type RagQueryResponse = {
  query_id: string;
  workflow: string;
  mode: "live" | "fixture" | "extractive_fallback";
  model: string | null;
  answer: string;
  key_risks: string[];
  citations: RagCitation[];
  steps: RagAgentStep[];
  total_duration_ms: number;
  verified?: boolean;
  verification_note?: string | null;
};

const SOURCE_TYPES: ReadonlyArray<{ value: RagSourceType; label: string }> = [
  { value: "filing", label: "Filing" },
  { value: "memo", label: "Memo" },
  { value: "covenant", label: "Covenant" },
  { value: "transcript", label: "Transcript" },
  { value: "note", label: "Note" },
];

const WORKFLOWS: ReadonlyArray<{
  id: RagWorkflowType;
  label: string;
  desc: string;
  sampleQuestion: string;
}> = [
  {
    id: "credit_qa",
    label: "Credit Q&A",
    desc: "Grounded credit synthesis across indexed filings & memos",
    sampleQuestion:
      "Compare leverage headroom, liquidity runway, and refinancing priorities across the indexed documents.",
  },
  {
    id: "covenant_risk",
    label: "Covenant & Risk Audit",
    desc: "Extract maintenance covenants, baskets & downside triggers",
    sampleQuestion:
      "Identify all financial maintenance covenants, leverage ceilings, and near-term maturity wall risks.",
  },
  {
    id: "earnings_diff",
    label: "Earnings & Filing Diff",
    desc: "Surface guidance shifts, margin pressure & capital allocation changes",
    sampleQuestion:
      "Summarize key quarter-over-quarter changes in free cash flow, capex guidance, and debt reduction plans.",
  },
];

function extractErrorMessage(body: unknown, fallback: string): string {
  if (typeof body === "object" && body !== null) {
    const obj = body as Record<string, unknown>;
    if (typeof obj.message === "string" && obj.message.trim()) return obj.message;
    if (typeof obj.detail === "string" && obj.detail.trim()) return obj.detail;
  }
  return fallback;
}

export function RagStudio({
  initialDocuments,
  initialError,
}: {
  initialDocuments: RagDocumentSummary[];
  initialError?: string | null;
}) {
  const { devMode, ragChunkSize, setRagChunkSize, ragTopK, setRagTopK } = useDevMode();

  // Corpus state
  const [docs, setDocs] = useState<RagDocumentSummary[]>(initialDocuments);
  const [corpusError, setCorpusError] = useState<string | null>(initialError ?? null);
  const [refreshingDocs, setRefreshingDocs] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Upload / paste form state
  const [title, setTitle] = useState("");
  const [sourceType, setSourceType] = useState<RagSourceType>("memo");
  const [issuerId, setIssuerId] = useState("");
  const [content, setContent] = useState("");
  const [chunkOverlap, setChunkOverlap] = useState(80);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null,
  );

  // Multi-agent workflow state
  const [workflow, setWorkflow] = useState<RagWorkflowType>("credit_qa");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [question, setQuestion] = useState(WORKFLOWS[0].sampleQuestion);
  const [running, setRunning] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [result, setResult] = useState<RagQueryResponse | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  async function refreshDocuments() {
    setRefreshingDocs(true);
    setCorpusError(null);
    try {
      const res = await fetch("/api/rag/documents", { cache: "no-store" });
      const body: unknown = await res.json();
      if (!res.ok || !Array.isArray(body)) {
        setCorpusError(extractErrorMessage(body, `Failed to load documents (HTTP ${res.status})`));
        return;
      }
      setDocs(body as RagDocumentSummary[]);
    } catch {
      setCorpusError("Network error while loading document corpus.");
    } finally {
      setRefreshingDocs(false);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setContent(text);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(txt|md)$/i, ""));
      }
      setUploadStatus({ kind: "ok", text: `Loaded ${file.name} (${text.length.toLocaleString("en-US")} chars).` });
    } catch {
      setUploadStatus({ kind: "err", text: "Could not read the selected file." });
    }
  }

  async function handleIngest(e: React.FormEvent) {
    e.preventDefault();
    setUploadStatus(null);
    if (!title.trim()) {
      setUploadStatus({ kind: "err", text: "Document title is required." });
      return;
    }
    if (content.trim().length < 10) {
      setUploadStatus({ kind: "err", text: "Document content must be at least 10 characters." });
      return;
    }
    const safeChunkSize = Math.min(2000, Math.max(150, ragChunkSize));
    const safeOverlap = Math.min(Math.min(400, safeChunkSize - 1), Math.max(0, chunkOverlap));

    setUploading(true);
    try {
      const res = await fetch("/api/rag/documents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          source_type: sourceType,
          issuer_id: issuerId.trim() ? issuerId.trim().toUpperCase() : null,
          content,
          chunk_size: safeChunkSize,
          chunk_overlap: safeOverlap,
        }),
      });
      const body: unknown = await res.json();
      if (!res.ok) {
        setUploadStatus({
          kind: "err",
          text: extractErrorMessage(body, `Upload failed (HTTP ${res.status})`),
        });
        return;
      }
      const created = body as RagDocumentSummary;
      setDocs((prev) => [created, ...prev.filter((d) => d.doc_id !== created.doc_id)]);
      setTitle("");
      setIssuerId("");
      setContent("");
      setUploadStatus({
        kind: "ok",
        text: `Indexed "${created.title}" into ${created.chunk_count} chunks.`,
      });
    } catch {
      setUploadStatus({ kind: "err", text: "Network error while indexing document." });
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(docId: string) {
    setDeletingId(docId);
    setCorpusError(null);
    try {
      const res = await fetch(`/api/rag/documents/${encodeURIComponent(docId)}`, {
        method: "DELETE",
      });
      if (!res.ok && res.status !== 204) {
        const body: unknown = await res.json().catch(() => null);
        setCorpusError(extractErrorMessage(body, `Delete failed (HTTP ${res.status})`));
        return;
      }
      setDocs((prev) => prev.filter((d) => d.doc_id !== docId));
      setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
    } catch {
      setCorpusError("Network error while deleting document.");
    } finally {
      setDeletingId(null);
    }
  }

  function toggleDocScope(docId: string) {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  }

  async function handleRunWorkflow(e: React.FormEvent) {
    e.preventDefault();
    setQueryError(null);
    if (question.trim().length < 3) {
      setQueryError("Enter a question of at least 3 characters.");
      return;
    }

    setRunning(true);
    try {
      const res = await fetch("/api/rag/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question: question.trim(),
          doc_ids: selectedDocIds,
          top_k: Math.min(12, Math.max(1, ragTopK)),
          workflow,
        }),
      });
      const body: unknown = await res.json();
      if (!res.ok) {
        setQueryError(extractErrorMessage(body, `Workflow failed (HTTP ${res.status})`));
        return;
      }
      setResult(body as RagQueryResponse);
    } catch {
      setQueryError("Network error while running RAG workflow.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div
      data-testid="rag-studio"
      className="grid grid-cols-1 gap-5 lg:grid-cols-[400px_minmax(0,1fr)]"
    >
      {/* LEFT COLUMN: Document Corpus & Ingest */}
      <div className="space-y-4">
        <section
          aria-label="Document corpus"
          className="rounded-[3px] border border-[rgba(237,234,227,0.14)] border-t-2 border-t-[#38BDF8]/50 bg-[#0A0C10] text-[#EDEAE3]"
        >
          <div className="flex items-center justify-between border-b border-[rgba(237,234,227,0.13)] px-4 py-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#38BDF8]">
                Indexed Corpus
              </p>
              <h2 className="mt-0.5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EDEAE3]">
                Document Corpus
              </h2>
              <p className="mt-0.5 font-readout font-mono text-[11px] tabular-nums text-[#8C8A84]">
                {docs.length} indexed document{docs.length === 1 ? "" : "s"}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refreshDocuments()}
              disabled={refreshingDocs}
            >
              {refreshingDocs ? "Syncing..." : "Refresh"}
            </Button>
          </div>

          <div className="space-y-2.5 p-3.5">
            {corpusError ? (
              <p
                role="alert"
                className="rounded-[2px] border border-[#FF5A45]/40 bg-[#FF5A45]/10 px-2.5 py-2 text-xs text-[#FF5A45]"
              >
                {corpusError}
              </p>
            ) : null}

            {docs.length === 0 ? (
              <p className="rounded-[2px] border border-[rgba(237,234,227,0.1)] bg-[#050608] p-3 text-xs text-[#8C8A84]">
                No documents indexed yet. Upload a .txt/.md file or paste a credit memo below.
              </p>
            ) : (
              <ul className="max-h-[340px] space-y-2 overflow-y-auto pr-0.5" data-testid="rag-doc-list">
                {docs.map((doc) => (
                  <li
                    key={doc.doc_id}
                    data-testid="rag-doc-item"
                    className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-2.5 transition-colors hover:border-[rgba(237,234,227,0.28)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[#EDEAE3]" title={doc.title}>
                          {doc.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge variant="muted" className="uppercase">
                            {doc.source_type}
                          </Badge>
                          {doc.issuer_id ? (
                            <Badge variant="default">{doc.issuer_id}</Badge>
                          ) : null}
                          {doc.preloaded ? (
                            <Badge variant="accent">PRELOADED</Badge>
                          ) : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDelete(doc.doc_id)}
                        disabled={deletingId === doc.doc_id}
                        aria-label={`Delete ${doc.title}`}
                        className="shrink-0 rounded-[2px] border border-[rgba(237,234,227,0.16)] px-2 py-0.5 font-mono text-[10px] text-[#A8A69F] transition-colors hover:border-[#FF5A45]/50 hover:bg-[#FF5A45]/10 hover:text-[#FF5A45] disabled:opacity-45"
                      >
                        {deletingId === doc.doc_id ? "..." : "Delete"}
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(237,234,227,0.08)] pt-1.5 font-readout font-mono text-[10px] tabular-nums text-[#8C8A84]">
                      <span>
                        {doc.chunk_count} chunks · {doc.char_count.toLocaleString("en-US")} chars
                      </span>
                      <span>{fmtTime(doc.created_at)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Upload / Paste Memo Form */}
        <section
          aria-label="Add document to corpus"
          className="rounded-[3px] border border-[rgba(237,234,227,0.14)] bg-[#0A0C10] text-[#EDEAE3]"
        >
          <div className="border-b border-[rgba(237,234,227,0.13)] px-4 py-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#38BDF8]">
              Corpus Ingestion
            </p>
            <h2 className="mt-0.5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EDEAE3]">
              Ingest Filing or Credit Memo
            </h2>
            <p className="mt-0.5 text-xs text-[#8C8A84]">
              Upload a local <span className="font-mono">.txt</span> / <span className="font-mono">.md</span> file or paste raw text directly.
            </p>
          </div>

          <form onSubmit={(e) => void handleIngest(e)} className="space-y-3 p-4 text-xs">
            <div>
              <label
                htmlFor="rag-file-upload"
                className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-[#A8A69F]"
              >
                Upload file (.txt, .md)
              </label>
              <input
                id="rag-file-upload"
                type="file"
                accept=".txt,.md,text/plain,text/markdown"
                onChange={(e) => void handleFileSelect(e)}
                className="block w-full cursor-pointer rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-2.5 py-1.5 font-mono text-[11px] text-[#A8A69F] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none file:mr-3 file:rounded-[3px] file:border-0 file:bg-[#EDEAE3] file:px-2 file:py-0.5 file:font-mono file:text-[11px] file:font-medium file:text-[#050608]"
              />
            </div>

            <div>
              <label
                htmlFor="rag-doc-title"
                className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-[#A8A69F]"
              >
                Document title
              </label>
              <input
                id="rag-doc-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. UPS Q3 2026 Senior Notes Indenture Excerpt"
                maxLength={160}
                className="w-full rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-2.5 py-1.5 text-xs text-[#EDEAE3] placeholder:text-[#8C8A84] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="rag-source-type"
                  className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-[#A8A69F]"
                >
                  Source type
                </label>
                <select
                  id="rag-source-type"
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as RagSourceType)}
                  className="w-full rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-2.5 py-1.5 font-mono text-xs text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
                >
                  {SOURCE_TYPES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="rag-issuer-tag"
                  className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-[#A8A69F]"
                >
                  Issuer tag (optional)
                </label>
                <input
                  id="rag-issuer-tag"
                  type="text"
                  value={issuerId}
                  onChange={(e) => setIssuerId(e.target.value)}
                  placeholder="UPS"
                  maxLength={32}
                  className="w-full rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-2.5 py-1.5 font-mono text-xs uppercase text-[#EDEAE3] placeholder:text-[#8C8A84] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="rag-doc-content"
                className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-[#A8A69F]"
              >
                Document text
              </label>
              <textarea
                id="rag-doc-content"
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Paste credit memo, covenant language, earnings transcript, or filing excerpt..."
                className="w-full rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-2.5 py-2 font-mono text-[11px] leading-relaxed text-[#EDEAE3] placeholder:text-[#8C8A84] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
              />
            </div>

            {/* Dev Mode Chunking Controls */}
            {devMode ? (
              <div
                data-testid="rag-dev-chunk-controls"
                className="grid grid-cols-2 gap-2.5 rounded-[3px] border border-[rgba(69,224,188,0.35)] bg-[#050608] p-2.5"
              >
                <div>
                  <label
                    htmlFor="rag-chunk-size"
                    className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-[#45E0BC]"
                  >
                    Dev · chunk_size
                  </label>
                  <input
                    id="rag-chunk-size"
                    type="number"
                    min={150}
                    max={2000}
                    step={50}
                    value={ragChunkSize}
                    onChange={(e) => setRagChunkSize(Number(e.target.value) || 600)}
                    className="w-full rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#0A0C10] px-2 py-1 font-readout font-mono text-xs tabular-nums text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="rag-chunk-overlap"
                    className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-[#45E0BC]"
                  >
                    Dev · chunk_overlap
                  </label>
                  <input
                    id="rag-chunk-overlap"
                    type="number"
                    min={0}
                    max={400}
                    step={10}
                    value={chunkOverlap}
                    onChange={(e) => setChunkOverlap(Number(e.target.value) || 0)}
                    className="w-full rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#0A0C10] px-2 py-1 font-readout font-mono text-xs tabular-nums text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
                  />
                </div>
              </div>
            ) : null}

            {uploadStatus ? (
              <p
                role={uploadStatus.kind === "err" ? "alert" : "status"}
                className={
                  uploadStatus.kind === "err"
                    ? "rounded-[2px] border border-[#FF5A45]/40 bg-[#FF5A45]/10 px-2.5 py-1.5 text-xs text-[#FF5A45]"
                    : "rounded-[2px] border border-[#45E0BC]/35 bg-[#45E0BC]/10 px-2.5 py-1.5 text-xs text-[#45E0BC]"
                }
              >
                {uploadStatus.text}
              </p>
            ) : null}

            <Button type="submit" variant="primary" size="sm" disabled={uploading} className="w-full">
              {uploading ? "Indexing document..." : "Index document"}
            </Button>
          </form>
        </section>
      </div>

      {/* RIGHT COLUMN: Specialized Multi-Agent Document Workflow */}
      <div className="space-y-4">
        <section
          aria-label="Multi-agent document workflow"
          className="rounded-[3px] border border-[rgba(237,234,227,0.14)] border-t-2 border-t-[#45E0BC]/50 bg-[#0A0C10] text-[#EDEAE3]"
        >
          <div className="border-b border-[rgba(237,234,227,0.13)] px-4 py-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#45E0BC]">
              Retrieval &amp; Synthesis
            </p>
            <h2 className="mt-0.5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EDEAE3]">
              Multi-Agent Document Workflow
            </h2>
            <p className="mt-0.5 text-xs text-[#8C8A84]">
              Orchestrates Retriever Agent → Risk Extractor Agent → Grounded Synthesizer Agent over your corpus.
            </p>
          </div>

          <form onSubmit={(e) => void handleRunWorkflow(e)} className="space-y-4 p-4 text-xs">
            {/* Workflow selector */}
            <fieldset className="space-y-1.5">
              <legend className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#A8A69F]">
                Specialized workflow
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {WORKFLOWS.map((wf) => {
                  const active = workflow === wf.id;
                  return (
                    <button
                      key={wf.id}
                      type="button"
                      onClick={() => {
                        setWorkflow(wf.id);
                        setQuestion(wf.sampleQuestion);
                      }}
                      aria-pressed={active}
                      className={`rounded-[3px] border p-2.5 text-left transition-[background-color,border-color,color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] ${
                        active
                          ? "border-[#38BDF8]/70 bg-[#38BDF8]/12 text-[#EDEAE3]"
                          : "border-[rgba(237,234,227,0.14)] bg-[#050608] text-[#A8A69F] hover:border-[#38BDF8]/40 hover:text-[#EDEAE3]"
                      }`}
                    >
                      <p className="font-mono text-xs font-semibold text-[#EDEAE3]">{wf.label}</p>
                      <p className="mt-1 text-[11px] leading-snug text-[#8C8A84]">{wf.desc}</p>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Optional document scope */}
            {docs.length > 0 ? (
              <fieldset className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <legend className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#A8A69F]">
                    Document scope ({selectedDocIds.length === 0 ? "all documents" : `${selectedDocIds.length} selected`})
                  </legend>
                  {selectedDocIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setSelectedDocIds([])}
                      className="font-mono text-[10px] text-[#45E0BC] hover:underline"
                    >
                      Clear scope
                    </button>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {docs.map((doc) => {
                    const checked = selectedDocIds.includes(doc.doc_id);
                    return (
                      <label
                        key={doc.doc_id}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border px-2 py-1 text-[11px] transition-[background-color,border-color,color] duration-150 ${
                          checked
                            ? "border-[#45E0BC]/70 bg-[#45E0BC]/12 text-[#EDEAE3]"
                            : "border-[rgba(237,234,227,0.16)] bg-[#050608] text-[#A8A69F] hover:border-[#45E0BC]/40 hover:text-[#EDEAE3]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDocScope(doc.doc_id)}
                          className="accent-[#45E0BC]"
                        />
                        <span className="max-w-[200px] truncate">{doc.title}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ) : null}

            {/* Question input */}
            <div>
              <label
                htmlFor="rag-question"
                className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-[#A8A69F]"
              >
                Research question
              </label>
              <textarea
                id="rag-question"
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a credit research, covenant, or filing comparison question..."
                className="w-full rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-3 py-2 text-xs leading-relaxed text-[#EDEAE3] placeholder:text-[#8C8A84] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
              />
            </div>

            {/* Dev Mode top_k control */}
            {devMode ? (
              <div
                data-testid="rag-dev-topk-control"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-[rgba(69,224,188,0.35)] bg-[#050608] px-3 py-2"
              >
                <label
                  htmlFor="rag-top-k"
                  className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#45E0BC]"
                >
                  Dev · Retriever top_k chunks
                </label>
                <input
                  id="rag-top-k"
                  type="number"
                  min={1}
                  max={12}
                  value={ragTopK}
                  onChange={(e) => setRagTopK(Number(e.target.value) || 5)}
                  className="w-20 rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#0A0C10] px-2 py-1 text-right font-readout font-mono text-xs tabular-nums text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
                />
              </div>
            ) : null}

            {queryError ? (
              <p
                role="alert"
                className="rounded-[2px] border border-[#FF5A45]/40 bg-[#FF5A45]/10 px-3 py-2 text-xs text-[#FF5A45]"
              >
                {queryError}
              </p>
            ) : null}

            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-[#8C8A84]">
                Grounded citations strictly bound to retrieved chunks
              </span>
              <Button type="submit" variant="primary" disabled={running}>
                {running ? "Running 3-agent pipeline..." : "Run RAG workflow"}
              </Button>
            </div>
          </form>
        </section>

        {/* RESULTS DISPLAY */}
        {result ? (
          <section
            aria-label="RAG workflow output"
            data-testid="rag-result"
            className="space-y-4 rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#0A0C10] p-4 text-[#EDEAE3]"
          >
            {/* Header & Mode Badge */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.13)] pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#EDEAE3]">
                  3-Agent Pipeline Trace
                </h3>
                <Badge
                  variant={
                    result.mode === "live"
                      ? "warning"
                      : result.mode === "extractive_fallback"
                        ? "indigo"
                        : "default"
                  }
                >
                  {result.mode === "live"
                    ? `LIVE ${result.model ?? ""}`.trim()
                    : result.mode === "extractive_fallback"
                      ? "EXTRACTIVE FALLBACK"
                      : "FIXTURE MODE"}
                </Badge>
                {result.verified === false ? (
                  <Badge variant="warning">UNVERIFIED PROSE</Badge>
                ) : null}
              </div>
              <span className="font-readout font-mono text-[11px] tabular-nums text-[#8C8A84]">
                {result.query_id} · {fmtMs(result.total_duration_ms)}
              </span>
            </div>

            {result.verification_note ? (
              <div
                role="status"
                className={
                  result.verified === false
                    ? "rounded-[2px] border border-[#FFB020]/35 bg-[#FFB020]/10 px-3 py-2 text-xs text-[#FFD17A]"
                    : "rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#050608] px-3 py-2 text-xs text-[#A8A69F]"
                }
              >
                {result.verification_note}
              </div>
            ) : null}

            {/* 3-Agent Pipeline Trace Strip */}
            <div
              data-testid="rag-pipeline-trace"
              className="grid grid-cols-1 gap-2 md:grid-cols-3"
            >
              {result.steps.map((step, idx) => (
                <div
                  key={`${step.agent}-${idx}`}
                  className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#EDEAE3]">
                      {idx + 1}. {step.agent}
                    </span>
                    <span
                      className={`font-readout font-mono text-[10px] tabular-nums ${
                        step.status === "ok" ? "text-[#45E0BC]" : "text-[#FFB020]"
                      }`}
                    >
                      {fmtMs(step.duration_ms)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[#8C8A84]">{step.summary}</p>
                </div>
              ))}
            </div>

            {/* Grounded Synthesis Answer */}
            <div className="rounded-[2px] border border-[rgba(237,234,227,0.13)] border-l-2 border-l-[#45E0BC] bg-[#050608] p-3.5">
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#A8A69F]">
                Grounded synthesis
              </p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#EDEAE3]">
                {result.answer}
              </p>
            </div>

            {/* Extracted Risk Signals */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#FFB020]">
                  Extracted Risk Signals
                </h4>
                <span className="font-readout font-mono text-[11px] tabular-nums text-[#8C8A84]">
                  {result.key_risks.length}
                </span>
              </div>
              {result.key_risks.length === 0 ? (
                <p className="rounded-[2px] border border-[rgba(237,234,227,0.1)] bg-[#050608] px-3 py-2 text-xs text-[#8C8A84]">
                  No elevated risk signals extracted from the retrieved chunks.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {result.key_risks.map((risk, i) => (
                    <li
                      key={`${i}-${risk.slice(0, 24)}`}
                      className="flex items-start gap-2 rounded-[2px] border border-[rgba(255,176,32,0.25)] bg-[#FFB020]/[0.06] px-3 py-2 text-xs leading-relaxed text-[#EDEAE3]"
                    >
                      <span className="mt-0.5 font-readout font-mono text-[10px] tabular-nums text-[#FFB020]">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span>{risk}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Cited Source Chunks */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#A8A69F]">
                  Cited Source Chunks
                </h4>
                <span className="font-readout font-mono text-[11px] tabular-nums text-[#8C8A84]">
                  {result.citations.length}
                </span>
              </div>
              {result.citations.length === 0 ? (
                <p className="rounded-[2px] border border-[rgba(237,234,227,0.1)] bg-[#050608] px-3 py-2 text-xs text-[#8C8A84]">
                  No chunks matched this query.
                </p>
              ) : (
                <ul className="space-y-2" data-testid="rag-citations">
                  {result.citations.map((c) => (
                    <li
                      key={c.chunk_id}
                      className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-[2px] border border-[rgba(69,224,188,0.3)] bg-[#45E0BC]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#45E0BC]">
                            {c.chunk_id}
                          </span>
                          <span className="text-xs font-medium text-[#EDEAE3]">{c.doc_title}</span>
                        </div>
                        <span className="font-readout font-mono text-[11px] tabular-nums text-[#6C9CFF]">
                          score {c.score.toFixed(3)}
                        </span>
                      </div>
                      <blockquote className="mt-2 border-l border-[rgba(237,234,227,0.2)] pl-2.5 text-xs leading-relaxed text-[#A8A69F]">
                        {c.excerpt}
                      </blockquote>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Dev Mode Raw JSON Response */}
            {devMode ? (
              <div
                data-testid="rag-dev-raw-json"
                className="space-y-2 border-t border-[rgba(237,234,227,0.13)] pt-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#45E0BC]">
                    Dev · Raw RAG Response JSON
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRawJson((s) => !s)}
                    className="rounded-[2px] border border-[rgba(69,224,188,0.35)] bg-[#050608] px-2 py-0.5 font-mono text-[10px] text-[#45E0BC]"
                  >
                    {showRawJson ? "Collapse JSON" : "Expand JSON"}
                  </button>
                </div>
                {showRawJson ? (
                  <pre className="max-h-64 overflow-auto rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-2.5 font-mono text-[10px] leading-relaxed text-[#A8A69F]">
                    {JSON.stringify(result, null, 2)}
                  </pre>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
