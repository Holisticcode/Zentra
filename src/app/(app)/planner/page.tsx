import { Suspense } from "react";
import { tenantPage } from "@/lib/auth";
import { PlannerView } from "./PlannerView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Planner" };
export default async function PlannerPage() {
  await tenantPage(async () => null, { perm: ["planner"] });
  return <Suspense><PlannerView /></Suspense>;
}
