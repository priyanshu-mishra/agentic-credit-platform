"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type NavIconKind =
  | "overview"
  | "research"
  | "harness"
  | "rag"
  | "portfolio"
  | "approvals"
  | "traces"
  | "issuers";

type NavItem = {
  href: string;
  label: string;
  exact?: boolean;
  icon: NavIconKind;
};

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Overview", exact: true, icon: "overview" },
  { href: "/research", label: "Research", icon: "research" },
  { href: "/harness", label: "Harness", icon: "harness" },
  { href: "/rag", label: "Document RAG", icon: "rag" },
  { href: "/portfolio", label: "Portfolio", icon: "portfolio" },
  { href: "/approvals", label: "Approvals", icon: "approvals" },
  { href: "/traces", label: "Traces", icon: "traces" },
  { href: "/issuers", label: "Issuers", icon: "issuers" },
];

function NavIcon({ kind, active }: { kind: NavIconKind; active: boolean }) {
  const cls = cn(
    "h-[14px] w-[14px] shrink-0 transition-[color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
    active ? "text-[var(--nav-active-bar)]" : "text-[#8C8A84] group-hover:text-[#EDEAE3]",
  );

  switch (kind) {
    case "overview":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" className={cls}>
          <rect x="2" y="2" width="5" height="5" />
          <rect x="9" y="2" width="5" height="5" />
          <rect x="2" y="9" width="5" height="5" />
          <rect x="9" y="9" width="5" height="5" />
        </svg>
      );
    case "research":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" className={cls}>
          <path d="M3 3.5h10M3 7h7M3 10.5h5" strokeLinecap="round" />
          <circle cx="11.5" cy="11" r="2.25" />
          <path d="m13.2 12.7 1.3 1.3" strokeLinecap="round" />
        </svg>
      );
    case "harness":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" className={cls}>
          <circle cx="3.5" cy="8" r="1.5" />
          <circle cx="12.5" cy="4" r="1.5" />
          <circle cx="12.5" cy="12" r="1.5" />
          <path d="M5 7.4 11 4.6M5 8.6l6 2.8" strokeLinecap="round" />
        </svg>
      );
    case "rag":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" className={cls}>
          <path d="M3.5 2.5h6l3 3v8h-9v-11Z" strokeLinejoin="round" />
          <path d="M9.5 2.5v3h3M5.5 8h5M5.5 10.5h3.5" strokeLinecap="round" />
        </svg>
      );
    case "portfolio":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" className={cls}>
          <path d="M2.5 13h11" strokeLinecap="round" />
          <path d="M4 13V8.5M8 13V4.5M12 13V6.5" strokeLinecap="round" />
          <path d="M3.5 6 7.5 3l4.5 2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "approvals":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" className={cls}>
          <path d="M8 2 3 4v4c0 3 2.1 5.2 5 6 2.9-.8 5-3 5-6V4L8 2Z" strokeLinejoin="round" />
          <path d="m5.8 8.2 1.5 1.5 3-3.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "traces":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" className={cls}>
          <path d="M2 8h2.5l1.5-3.5 2.5 7 1.5-3.5H14" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "issuers":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" className={cls}>
          <path d="M2.5 13.5h11" strokeLinecap="round" />
          <path d="M4 13.5V4.5l4-2 4 2v9" strokeLinejoin="round" />
          <path d="M6.5 7h3M6.5 9.5h3" strokeLinecap="round" />
        </svg>
      );
  }
}

export function Nav() {
  const path = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="shrink-0 border-b border-[rgba(237,234,227,0.13)] bg-[#050608] px-2 py-2 md:w-48 md:border-b-0 md:border-r md:px-2.5 md:py-3"
    >
      <div className="mb-2 hidden px-2.5 font-readout text-[10px] uppercase tracking-[0.12em] text-[#8C8A84] md:block">
        Workbench
      </div>
      <ul className="flex gap-1 overflow-x-auto text-[13px] md:block md:space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const on = item.exact ? path === item.href : path === item.href || path.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "group relative flex items-center gap-2.5 whitespace-nowrap rounded-[2px] px-2.5 py-1.5 text-[13px] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
                  on
                    ? "bg-[#0A0D13] font-medium text-[#EDEAE3]"
                    : "text-[#A8A69F] hover:bg-[#141A24] hover:text-[#EDEAE3]",
                )}
              >
                {on ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-1 left-0 hidden w-[2px] bg-[var(--nav-active-bar)] md:block"
                  />
                ) : null}
                <NavIcon kind={item.icon} active={on} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
