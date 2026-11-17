import { tenantPage } from "@/lib/auth";
import { TeamView } from "./TeamView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Team" };
export default async function TeamPage() {
  await tenantPage(async () => null, { perm: ["team"] });
  return <TeamView />;
}
