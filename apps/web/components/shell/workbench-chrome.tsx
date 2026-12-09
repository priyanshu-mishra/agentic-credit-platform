"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Nav } from "@/components/shell/nav";
import { OnboardingGuide } from "@/components/shell/onboarding-guide";
import { useDevMode } from "@/components/shell/dev-mode-provider";
import { ThemeToggleButton } from "@/components/shell/theme-provider";
import { cn } from "@/lib/utils";

export type WorkbenchChromeProps = {
  modeLabel: string;
  syntheticLabel: string;
  apiLabel: string;
  apiOk: boolean;
  syntheticData: boolean;
  unreachableReason?: string;
  defaultAsOf: string;
  children: React.ReactNode;
};

function DevToggleButton({ compact = false }: { compact?: boolean }) {
  const { devMode, toggleDevMode } = useDevMode();
  return (
    <button
      type="button"
      onClick={toggleDevMode}
      aria-pressed={devMode}
      title="Toggle Developer Mode (Cmd+Shift+D / Ctrl+Shift+D)"
      data-testid="dev-mode-toggle"
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border font-readout text-[11px] leading-none transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
        compact ? "h-[22px] px-2" : "h-[24px] px-2",
        devMode
          ? "border-[#45E0BC]/45 bg-[#45E0BC]/12 text-[#45E0BC]"
          : "border-[rgba(237,234,227,0.18)] bg-[#0A0C10] text-[#A8A69F] hover:border-[rgba(237,234,227,0.36)] hover:text-[#EDEAE3]",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "h-1.5 w-1.5 rounded-none",
          devMode ? "bg-[#45E0BC]" : "bg-[#8C8A84]",
        )}
      />
      <span>Dev</span>
    </button>
  );
}

function StatusReadouts({
  modeLabel,
  syntheticLabel,
  apiLabel,
  apiOk,
  syntheticData,
  unreachableReason,
  defaultAsOf,
  includeDevToggle = false,
}: Omit<WorkbenchChromeProps, "children"> & { includeDevToggle?: boolean }) {
  return (
    <>
      <Badge variant={apiOk ? "default" : "warning"} data-testid="mode-badge" className="shrink-0 whitespace-nowrap">
        {modeLabel}
      </Badge>
      <Badge
        variant={apiOk && !syntheticData ? "default" : "warning"}
        data-testid="synthetic-badge"
        className="shrink-0 whitespace-nowrap"
      >
        {syntheticLabel}
      </Badge>
      <span
        className="shrink-0 whitespace-nowrap font-readout text-[11px] text-[#8C8A84]"
        data-testid="data-cutoff"
      >
        Default data cutoff: {defaultAsOf} (as-of)
      </span>
      <span
        className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap font-readout text-[11px] text-[#A8A69F]"
        data-testid="api-status"
      >
        <span
          aria-hidden="true"
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-none",
            apiOk ? "bg-[#45E0BC]" : "bg-[#FFB020]",
          )}
        />
        {apiLabel}
        {!apiOk && unreachableReason ? <span className="text-[#FFB020]"> ({unreachableReason})</span> : null}
      </span>
      {includeDevToggle ? <DevToggleButton compact /> : null}
    </>
  );
}

export function WorkbenchChrome(props: WorkbenchChromeProps) {
  const {
    modeLabel,
    syntheticLabel,
    apiLabel,
    apiOk,
    syntheticData,
    unreachableReason,
    defaultAsOf,
    children,
  } = props;
  const pathname = usePathname();
  const { devMode, setOnboardingOpen } = useDevMode();
  const isLanding = pathname === "/";

  return (
    <div className="flex min-h-screen flex-col bg-[#050608] text-[#EDEAE3]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-[2px] focus:border focus:border-[#EDEAE3] focus:bg-[#0A0C10] focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[#EDEAE3] focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-[#EDEAE3]"
      >
        Skip to content
      </a>

      <OnboardingGuide />

      {isLanding ? (
        <>
          <header className="fixed inset-x-0 top-0 z-30 flex h-12 w-full items-center justify-between gap-3 border-b border-[rgba(237,234,227,0.13)] bg-[#050608]/85 px-4 text-[#EDEAE3] backdrop-blur-sm md:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.28)] bg-[#0A0C10] font-readout text-[11px] font-medium text-[#EDEAE3]"
              >
                A
              </span>
              <h1 className="font-display text-sm tracking-tight text-[#EDEAE3]">Aegis</h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <Link
                href="/research"
                className="inline-flex h-7 items-center rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-2.5 text-xs font-semibold text-[#050608] transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#F7F5F0] active:scale-[0.97]"
              >
                Enter workbench
              </Link>
              <Link
                href="/harness"
                className="hidden h-7 items-center rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-transparent px-2.5 text-xs font-medium text-[#EDEAE3] transition-[transform,border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[#EDEAE3] hover:bg-[#0A0C10] active:scale-[0.97] sm:inline-flex"
              >
                Harness
              </Link>
              <button
                type="button"
                onClick={() => setOnboardingOpen(true)}
                className="inline-flex h-7 items-center rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-transparent px-2.5 text-xs font-medium text-[#A8A69F] transition-[transform,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[rgba(237,234,227,0.36)] hover:text-[#EDEAE3] active:scale-[0.97]"
              >
                Guide
              </button>
              <ThemeToggleButton />
            </div>
          </header>

          <main id="main" tabIndex={-1} className="min-h-screen w-full bg-[#050608] pb-[38px] focus:outline-none">
            {children}
          </main>

          <footer className="fixed inset-x-0 bottom-0 z-30 flex h-[38px] w-full items-center gap-x-2.5 overflow-x-auto border-t border-[rgba(237,234,227,0.13)] bg-[#050608] px-4 font-readout text-[11px] text-[#A8A69F]">
            <StatusReadouts
              modeLabel={modeLabel}
              syntheticLabel={syntheticLabel}
              apiLabel={apiLabel}
              apiOk={apiOk}
              syntheticData={syntheticData}
              unreachableReason={unreachableReason}
              defaultAsOf={defaultAsOf}
              includeDevToggle
            />
          </footer>
        </>
      ) : (
        <>
          <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[rgba(237,234,227,0.13)] bg-[#050608] px-4 py-2 text-[#EDEAE3]">
            <Link href="/" className="flex items-center gap-2 rounded-[2px] transition-opacity hover:opacity-90">
              <span
                aria-hidden="true"
                className="inline-flex h-5 w-5 items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.28)] bg-[#0A0C10] font-readout text-[11px] font-medium text-[#EDEAE3]"
              >
                A
              </span>
              <h1 className="font-display text-sm tracking-tight text-[#EDEAE3]">Aegis</h1>
            </Link>
            <span aria-hidden="true" className="hidden h-3.5 w-px bg-[rgba(237,234,227,0.13)] sm:inline-block" />
            <Badge variant={apiOk ? "default" : "warning"} data-testid="mode-badge">
              {modeLabel}
            </Badge>
            <Badge variant={apiOk && !syntheticData ? "default" : "warning"} data-testid="synthetic-badge">
              {syntheticLabel}
            </Badge>
            <span className="font-readout text-[11px] text-[#8C8A84]" data-testid="data-cutoff">
              Default data cutoff: {defaultAsOf} (as-of)
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnboardingOpen(true)}
                className="inline-flex h-[24px] items-center rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#0A0C10] px-2 font-readout text-[11px] text-[#A8A69F] transition-[transform,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[rgba(237,234,227,0.36)] hover:text-[#EDEAE3] active:scale-[0.97]"
              >
                Guide
              </button>
              <ThemeToggleButton compact />
              <DevToggleButton />
              <span className="flex items-center gap-2 font-readout text-[11px] text-[#A8A69F]" data-testid="api-status">
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-none",
                    apiOk ? "bg-[#45E0BC]" : "bg-[#FFB020]",
                  )}
                />
                {apiLabel}
                {!apiOk && unreachableReason ? <span className="text-[#FFB020]"> ({unreachableReason})</span> : null}
              </span>
            </div>
          </header>

          <div className="flex flex-1 flex-col md:flex-row">
            <Nav />
            <main id="main" tabIndex={-1} className="min-w-0 flex-1 bg-[#050608] p-4 focus:outline-none md:p-6">
              {children}
            </main>
          </div>

          <footer className="flex min-h-[38px] flex-wrap items-center justify-between gap-2 border-t border-[rgba(237,234,227,0.13)] bg-[#050608] px-4 py-1.5 font-readout text-[11px] text-[#8C8A84]">
            <span>Independent portfolio project. Not affiliated with any employer. No investment advice.</span>
            <span className="flex items-center gap-2 text-[#A8A69F]">
              <span className={devMode ? "text-[#45E0BC]" : "text-[#8C8A84]"}>
                {devMode ? "DEV MODE ACTIVE" : "DEV MODE OFF"}
              </span>
              <span aria-hidden="true" className="text-[rgba(237,234,227,0.28)]">
                /
              </span>
              <span>Cmd+Shift+D</span>
            </span>
          </footer>
        </>
      )}
    </div>
  );
}
