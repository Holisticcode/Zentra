import { tenantPage } from "@/lib/auth";
import { PipelineView } from "./PipelineView";
export const dynamic = "force-dynamic";
export const metadata = { title: "Pipeline" };
export default async function Page() {
  await tenantPage(async () => null, { perm: ["pipeline"] });
  return <PipelineView />;
}
