import { Suspense } from "react";
import { tenantPage } from "@/lib/auth";
import { IssuesView } from "./IssuesView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Issues" };
// Open to everyone signed in: projects can be shared with people whose role doesn't include Issues.
export default async function IssuesPage() {
  await tenantPage(async () => null);
  return <Suspense><IssuesView /></Suspense>;
}
