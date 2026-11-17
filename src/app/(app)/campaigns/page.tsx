import { tenantPage } from "@/lib/auth";
import { CampaignsView } from "./CampaignsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Campaigns" };
export default async function CampaignsPage() {
  await tenantPage(async () => null, { perm: ["campaigns"] });
  return <CampaignsView />;
}
