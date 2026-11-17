import { Suspense } from "react";
import { tenantPage } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { driveConfigured } from "@/lib/drive";
import { DocumentsView } from "./DocumentsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Documents" };
export default async function DocumentsPage() {
  const s = await tenantPage(() => getSettings(), { perm: ["documents"] });
  return <Suspense><DocumentsView drive={{ configured: driveConfigured(), connected: !!s.driveRefreshToken, account: s.driveAccount }} /></Suspense>;
}
