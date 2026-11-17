import { tenantPage } from "@/lib/auth";
import { FollowUpsView } from "./FollowUpsView";
export const dynamic = "force-dynamic";
export const metadata = { title: "Follow-ups" };
export default async function Page() {
  await tenantPage(async () => null, { perm: ["followups"] });
  return <FollowUpsView />;
}
