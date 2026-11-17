import { notFound } from "next/navigation";
import { getPlan, withShare } from "@/lib/planner";
import { SharedPlan } from "./SharedPlan";
import { rangeOf } from "@/lib/plandates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Planner", robots: { index: false, follow: false } };

/** What a client sees from a share link: one project's plan, nothing else. */
export default async function SharedPlanPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ date?: string; mode?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const mode = sp.mode === "month" ? "month" : sp.mode === "day" ? "day" : "week";
  const cursor = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : new Date().toLocaleDateString("en-CA");
  const r = rangeOf(mode, new Date(cursor + "T09:00:00"));
  const data = await withShare(token, async (share) => {
    const plan = await getPlan(share.projectId, r.from, r.to);
    const brand = await import("@/db").then(async ({ db, schema }) => (await db.select({ c: schema.settings.brandColor, logo: schema.settings.logoDataUrl, name: schema.settings.companyName }).from(schema.settings))[0]);
    return { share: { name: share.name, canApprove: share.canApprove }, company: brand, plan: JSON.parse(JSON.stringify({ ...plan, project: { name: plan.project.name, status: plan.project.status, clientName: plan.project.clientName } })) };
  });
  if (!data) notFound();
  return <SharedPlan token={token} mode={mode} date={cursor} {...data} />;
}
