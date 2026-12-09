"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ACTIVE = [
  { href: "/research", label: "Research" },
  { href: "/issuers", label: "Issuers" },
];
const LATER = ["Portfolio", "Approvals", "Traces", "Evaluations"];

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Primary" className="shrink-0 border-b border-slate-300 bg-slate-50 p-2 md:w-48 md:border-b-0 md:border-r">
      <ul className="flex gap-1 overflow-x-auto text-sm md:block md:space-y-1">
        {ACTIVE.map((i) => {
          const on = path === i.href || path.startsWith(`${i.href}/`);
          return (
            <li key={i.href}>
              <Link href={i.href} aria-current={on ? "page" : undefined} className={cn("block whitespace-nowrap rounded px-2 py-1.5", on ? "bg-teal-700 font-semibold text-white" : "text-slate-900 hover:bg-slate-200")}>
                {i.label}
              </Link>
            </li>
          );
        })}
        {LATER.map((label) => (
          <li key={label}>
            <a role="link" aria-disabled="true" tabIndex={0} className="block cursor-not-allowed whitespace-nowrap rounded px-2 py-1.5 text-slate-500">
              {label} <span className="text-xs">(later)</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
