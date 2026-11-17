import { Suspense } from "react";
import { tenantPage } from "@/lib/auth";
import { CalendarView } from "./CalendarView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendar" };
export default async function CalendarPage() {
  await tenantPage(async () => null, { perm: ["calendar"] });
  return <Suspense><CalendarView /></Suspense>;
}
