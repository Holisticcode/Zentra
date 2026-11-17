import { tenantPage } from "@/lib/auth";
import { ForecastsView } from "./ForecastsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Forecasts" };
export default async function ForecastsPage() {
  await tenantPage(async () => null, { perm: ["forecasts"] });
  return <ForecastsView />;
}
