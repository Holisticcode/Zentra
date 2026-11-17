import { tenantPage } from "@/lib/auth";
import { insights } from "@/lib/analytics";
import { InsightsView } from "./InsightsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Insights" };
export default async function InsightsPage() {
  const d = await tenantPage(() => insights(), { perm: ["insights"] });
  return <InsightsView d={JSON.parse(JSON.stringify(d))} />;
}
