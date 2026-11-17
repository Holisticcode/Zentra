import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { listPlanProjects, saveProject } from "@/lib/planner";

/** Projects with how much is planned between ?from and ?to. POST creates or updates a project. */
export const GET = tenantApi(async (req) => {
  const sp = req.nextUrl.searchParams;
  const today = new Date().toLocaleDateString("en-CA");
  return NextResponse.json(await listPlanProjects(sp.get("from") ?? today, sp.get("to") ?? today));
});
export const POST = tenantApi(async (req, me) => NextResponse.json(await saveProject(me, await req.json())));
