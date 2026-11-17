import { Suspense } from "react";
import { tenantPage } from "@/lib/auth";
import { ReportsView } from "./ReportsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports" };
export default async function ReportsPage() {
  await tenantPage(async () => null, { perm: ["reports"] });
  return <Suspense><ReportsView /></Suspense>;
}
