import { Suspense } from "react";
import { tenantPage } from "@/lib/auth";
import { ProjectsView } from "./ProjectsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Projects" };
export default async function ProjectsPage() {
  await tenantPage(async () => null, { perm: ["projects"] });
  return <Suspense><ProjectsView /></Suspense>;
}
