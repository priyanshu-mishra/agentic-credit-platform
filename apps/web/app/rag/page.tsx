import { RagStudio, type RagDocumentSummary } from "@/components/rag/rag-studio";
import { apiBase } from "@/lib/api";

export const dynamic = "force-dynamic";

async function loadInitialDocuments(): Promise<{
  docs: RagDocumentSummary[];
  error: string | null;
}> {
  try {
    const res = await fetch(`${apiBase()}/v1/rag/documents`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      return { docs: [], error: `RAG service returned HTTP ${res.status}` };
    }
    const body: unknown = await res.json();
    if (!Array.isArray(body)) {
      return { docs: [], error: "Unexpected response from RAG document service" };
    }
    return { docs: body as RagDocumentSummary[], error: null };
  } catch {
    return { docs: [], error: "RAG document service is currently unreachable." };
  }
}

export default async function RagPage() {
  const { docs, error } = await loadInitialDocuments();

  return (
    <div className="space-y-5">
      <header className="space-y-1.5 border-b border-[rgba(237,234,227,0.13)] pb-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#45E0BC]">
          Custom Document RAG &amp; Multi-Agent Workflows
        </p>
        <h2 className="text-xl font-semibold tracking-tight text-[#EDEAE3]">Document Studio</h2>
        <p className="max-w-3xl text-sm text-[#A8A69F]">
          Index custom credit memos, covenant indentures, or filing excerpts and execute specialized
          3-agent retrieval, risk extraction, and grounded synthesis workflows with chunk-level
          citations.
        </p>
      </header>

      <RagStudio initialDocuments={docs} initialError={error} />
    </div>
  );
}
