import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusPulse } from "@/components/ui/motion-primitives";
import { Separator } from "@/components/ui/separator";
import type { Check, Revision } from "@/lib/types";
import type { RunView } from "@/lib/run-view";

function CheckIcon({ passed, hard }: { passed: boolean; hard: boolean }) {
  if (passed) {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2DD4BF]"
      >
        <circle cx="8" cy="8" r="6" className="opacity-45" />
        <path d="M5.5 8.2 7.2 9.9 10.7 6.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (hard) {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F87171]"
      >
        <circle cx="8" cy="8" r="6" className="opacity-45" />
        <path d="M6 6l4 4M10 6l-4 4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FBBF24]"
    >
      <path d="M8 2.5 14 13H2L8 2.5Z" strokeLinejoin="round" className="opacity-55" />
      <path d="M8 6.5v3M8 11.25h.01" strokeLinecap="round" />
    </svg>
  );
}

function CheckList({ checks }: { checks: Check[] }) {
  return (
    <ul className="space-y-1.5">
      {checks.map((c, i) => (
        <li
          key={`${c.check}-${c.claim_id}-${i}`}
          className="flex items-start gap-2 rounded-md border border-[#23272E] bg-[#16191E] px-2.5 py-2 text-xs"
          data-testid="check-row"
        >
          <CheckIcon passed={c.passed} hard={c.hard} />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={c.passed ? "accent" : c.hard ? "danger" : "warning"}>
                {c.passed ? "PASS" : c.hard ? "FAIL (blocking)" : "FAIL (advisory)"}
              </Badge>
              <span className="font-mono font-medium text-[#E6E8EB]">{c.check}</span>
              {c.claim_id ? (
                <span className="font-mono text-[11px] text-[#8B929C]">[{c.claim_id}]</span>
              ) : null}
            </div>
            {c.detail ? <p className="leading-relaxed text-[#C8CDD5]">{c.detail}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Group({ title, checks }: { title: string; checks: Check[] }) {
  if (checks.length === 0) return null;
  const hardChecks = checks.filter((c) => !c.passed && c.hard);
  const advisoryChecks = checks.filter((c) => !c.passed && !c.hard);
  const passedChecks = checks.filter((c) => c.passed);

  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#8B929C]">
          {title} ({checks.length})
        </h3>
      </div>

      {hardChecks.length > 0 ? (
        <div className="space-y-1.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#FCA5A5]">
            Hard-gate failures ({hardChecks.length})
          </p>
          <CheckList checks={hardChecks} />
        </div>
      ) : null}

      {advisoryChecks.length > 0 ? (
        <div className="space-y-1.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#FBBF24]">
            Advisory notices ({advisoryChecks.length})
          </p>
          <CheckList checks={advisoryChecks} />
        </div>
      ) : null}

      {passedChecks.length > 0 ? <CheckList checks={passedChecks} /> : null}
    </section>
  );
}

export function VerificationPanel({
  revision,
  view,
}: {
  revision: Revision | null;
  view: RunView;
}) {
  const v = revision?.verification;
  const failedChecks = v ? v.checks.filter((c) => !c.passed) : [];
  const passedChecks = v ? v.checks.filter((c) => c.passed) : [];

  return (
    <Card data-testid="verification-panel">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CardTitle>Verification</CardTitle>
          {v ? (
            <Badge
              variant={v.passed ? "accent" : "danger"}
              data-testid="verification-result"
            >
              {v.passed ? "PASSED" : "FAILED"}
            </Badge>
          ) : null}
        </div>
        {v ? (
          <span className="font-mono text-[11px] tabular-nums text-[#8B929C]">
            repair cycle {v.repair_cycle}
          </span>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-3.5">
        {view.verifications.length > 0 ? (
          <ol
            className="space-y-1.5 text-xs"
            aria-label="Verification history"
            data-testid="verification-history"
          >
            {view.verifications.map((x) => {
              const hadBlocking = x.checks.some((c) => !c.passed && c.hard);
              return (
                <li
                  key={x.seq}
                  className="flex items-start gap-2 rounded-md border border-[#23272E] bg-[#16191E]/70 px-2.5 py-1.5"
                >
                  <span
                    aria-hidden="true"
                    className={
                      x.passed
                        ? "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2DD4BF]"
                        : "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F87171]"
                    }
                  />
                  <span className="font-mono text-[11px] leading-relaxed text-[#C8CDD5]">
                    Cycle {x.repair_cycle ?? "?"}: {x.passed ? "passed" : "failed"} ({x.checks.length} checks
                    {hadBlocking ? ", blocking failures triggered a repair" : ""})
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="flex items-center gap-2 text-xs text-[#8B929C]">
            <StatusPulse color="muted" active={false} />
            <span>Waiting for verification...</span>
          </div>
        )}

        {v ? (
          <>
            <Separator />
            <Group title="Failed" checks={failedChecks} />
            <details className="group rounded-md border border-[#23272E] bg-[#16191E]/40 px-3 py-2">
              <summary className="cursor-pointer select-none font-mono text-[11px] font-semibold uppercase tracking-wider text-[#8B929C] transition-colors hover:text-[#E6E8EB]">
                Passed checks ({passedChecks.length})
              </summary>
              <div className="mt-2.5">
                <Group title="Passed" checks={passedChecks} />
              </div>
            </details>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
