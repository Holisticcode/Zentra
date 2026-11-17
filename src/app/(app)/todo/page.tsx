import { Suspense } from "react";
import { tenantPage } from "@/lib/auth";
import { TodoView } from "./TodoView";

export const dynamic = "force-dynamic";
export const metadata = { title: "To-do list" };
export default async function TodoPage() {
  await tenantPage(async () => null, { perm: ["todo"] });
  return <Suspense><TodoView /></Suspense>;
}
