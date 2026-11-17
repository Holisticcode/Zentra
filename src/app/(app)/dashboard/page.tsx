import { getDashboard } from "@/lib/dashboard";
import { tenantPage } from "@/lib/auth";
import { salesSummary } from "@/lib/analytics";
import { DashboardView } from "./DashboardView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

const RANGES: Record<string, number | null> = { "7d": 7, "30d": 30, "90d": 90, all: null };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range = "30d" } = await searchParams;
  const key = range in RANGES ? range : "30d";
  const [data, summary] = await tenantPage(() => Promise.all([getDashboard(RANGES[key]), salesSummary()]), { perm: ["dashboard"] });
  return <DashboardView data={data} range={key} summary={JSON.parse(JSON.stringify(summary))} />;
}
