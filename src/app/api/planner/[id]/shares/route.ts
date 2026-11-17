import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { createShare, listShares, revokeShare } from "@/lib/planner";

type Ctx = { params: Promise<{ id: string }> };
export const GET = tenantApi<Ctx>(async (_req, _me, { params }) => NextResponse.json(await listShares((await params).id)));
/** New client link. The full link is returned once; only a hash is stored. */
export const POST = tenantApi<Ctx>(async (req, me, { params }) => {
  const id = (await params).id;
  const { token } = await createShare(me, id, await req.json());
  const base = (process.env.APP_URL || req.nextUrl.origin).replace(/\/$/, "");
  return NextResponse.json({ url: `${base}/share/plan/${token}` });
});
export const DELETE = tenantApi<Ctx>(async (req) => { await revokeShare(req.nextUrl.searchParams.get("share") ?? ""); return NextResponse.json({ ok: true }); });
