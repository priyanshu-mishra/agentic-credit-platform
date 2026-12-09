import { formatValue, warningText } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

/** The only way numbers are rendered: kernel output + unit (+ warnings). Null shows "n/a" with its warning text. */
export function Num({ output, unit, warnings = [] }: { output: string | null; unit: string; warnings?: string[] }) {
  const f = formatValue(output, unit);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-1.5">
      <span
        title={f.title}
        data-testid="num"
        data-raw={output ?? "null"}
        className={
          f.isNull
            ? "font-mono tabular-nums text-[#8B929C]"
            : "font-mono font-semibold tabular-nums text-[#E6E8EB]"
        }
      >
        {f.text}
      </span>
      {warnings.map((w) => (
        <Badge key={w} variant="warning" className="normal-case tracking-normal" title={w}>
          Warning: {warningText(w)}
        </Badge>
      ))}
      {f.isNull && warnings.length === 0 ? (
        <span className="text-xs text-[#8B929C]">(no value reported)</span>
      ) : null}
    </span>
  );
}
