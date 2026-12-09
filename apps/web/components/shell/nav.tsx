"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  exact?: boolean;
  icon: "overview" | "research" | "issuers";
};

const ACTIVE: NavItem[] = [
  { href: "/", label: "Overview", exact: true, icon: "overview" },
  { href: "/research", label: "Research", icon: "research" },
  { href: "/issuers", label: "Issuers", icon: "issuers" },
];

const LATER = ["Portfolio", "Approvals", "Traces", "Evaluations"];

function NavIcon({ kind, active }: { kind: NavItem["icon"]; active: boolean }) {
  const cls = cn("h-4 w-4 shrink-0 transition-colors", active ? "text-[#2DD4BF]" : "text-[#8B929C] group-hover:text-[#E6E8EB]");
  if (kind === "overview") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={cls}>
        <rect x="2" y="2" width="5" height="5" rx="1" />
        <rect x="9" y="2" width="5" height="5" rx="1" />
        <rect x="2" y="9" width="5" height="5" rx="1" />
        <rect x="9" y="9" width="5" height="5" rx="1" />
      </svg>
    );
  }
  if (kind === "research") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={cls}>
        <path d="M3 3.5h10M3 7h7M3 10.5h5" strokeLinecap="round" />
        <circle cx="11.5" cy="11" r="2.25" />
        <path d="m13.2 12.7 1.3 1.3" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={cls}>
      <path d="M2.5 13.5h11" strokeLinecap="round" />
      <path d="M4 13.5V4.5l4-2 4 2v9" strokeLinejoin="round" />
      <path d="M6.5 7h3M6.5 9.5h3" strokeLinecap="round" />
    </svg>
  );
}

export function Nav() {
  const path = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="shrink-0 border-b border-[#23272E] bg-[#0D0F13] px-2 py-2 md:w-52 md:border-b-0 md:border-r md:px-2.5 md:py-3"
    >
      <div className="mb-2 hidden px-2 text-[10px] font-semibold uppercase tracking-widest text-[#8B929C] md:block">
        Workbench
      </div>
      <ul className="flex gap-1 overflow-x-auto text-sm md:block md:space-y-0.5">
        {ACTIVE.map((i) => {
          const on = i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "group relative flex items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm transition-colors duration-150",
                  on
                    ? "bg-[#16191E] font-medium text-[#E6E8EB] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]"
                    : "text-[#8B929C] hover:bg-[#111317] hover:text-[#E6E8EB]",
                )}
              >
                {on ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-1.5 left-0 hidden w-0.5 rounded-r bg-[#2DD4BF] md:block"
                  />
                ) : null}
                <NavIcon kind={i.icon} active={on} />
                <span>{i.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 hidden border-t border-[#23272E] pt-3 md:block">
        <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-widest text-[#8B929C]">
          Roadmap
        </div>
        <ul className="space-y-0.5 text-sm">
          {LATER.map((label) => (
            <li key={label}>
              <a
                role="link"
                aria-disabled="true"
                tabIndex={0}
                className="flex cursor-not-allowed items-center justify-between whitespace-nowrap rounded-md px-2.5 py-1.5 text-[#8B929C]/70"
              >
                <span>{label}</span>
                <span className="font-mono text-[10px] text-[#8B929C]/60">later</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
