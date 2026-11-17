import { tenantPage } from "@/lib/auth";
import { CallsView } from "./CallsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calls" };
export default async function CallsPage() {
  await tenantPage(async () => null, { perm: ["calls"] });
  return <CallsView />;
}
