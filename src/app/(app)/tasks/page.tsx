import { Suspense } from "react";
import { tenantPage } from "@/lib/auth";
import { TasksView } from "./TasksView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tasks" };
export default async function TasksPage() {
  await tenantPage(async () => null, { perm: ["tasks"] });
  return <Suspense><TasksView /></Suspense>;
}
