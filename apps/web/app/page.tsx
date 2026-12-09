import { LandingExperience } from "@/components/landing/landing-experience";
import { upstream } from "@/lib/api";
import { parseRunList } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  const runsRes = await upstream("/v1/runs", parseRunList, { timeoutMs: 1500 });
  const runs = runsRes.ok ? runsRes.data : [];
  const apiOnline = runsRes.ok;

  return <LandingExperience runs={runs} apiOnline={apiOnline} />;
}
