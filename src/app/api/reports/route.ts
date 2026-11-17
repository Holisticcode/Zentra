import { NextResponse } from "next/server";
import { HttpError, can, tenantApi } from "@/lib/auth";
import { attendanceReport, callsReport, followupsReport, leadsReport, reportPeople, tasksReport } from "@/lib/reports";

/** ?type=attendance|tasks|leads|calls|followups&from=&to=&who= */
export const GET = tenantApi(async (req, me) => {
  const sp = req.nextUrl.searchParams;
  const type = sp.get("type") ?? "attendance", from = sp.get("from") ?? "", to = sp.get("to") ?? "", who = sp.get("who") || null;
  if (type === "people") return NextResponse.json(await reportPeople(me));
  if (type === "attendance") return NextResponse.json(await attendanceReport(me, from, to, who));
  if (type === "tasks") return NextResponse.json(await tasksReport(me, from, to, who));
  if ((type === "leads" || type === "followups") && !can(me, "leads", 1)) throw new HttpError(403, "Your role doesn't include leads.");
  if (type === "leads") return NextResponse.json(await leadsReport(me, from, to, who));
  if (type === "calls") { if (!can(me, "calls", 1)) throw new HttpError(403, "Your role doesn't include calls."); return NextResponse.json(await callsReport(me, from, to, who)); }
  if (type === "followups") return NextResponse.json(await followupsReport(me, who));
  throw new HttpError(400, "Unknown report");
});
