import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, audit, can, userApi } from "@/lib/auth";
import { listShares, revokeShare } from "@/lib/issues";
import { bridgeOn, createShare } from "@/lib/bridge";
import { target } from "@/lib/issueAccess";

// Sharing one of this company's projects: its owner, a company owner, or Issues at full access.
async function mine(req: Request & { nextUrl: URL }, me: Parameters<typeof target>[0]) {
  const t = await target(me, `p:${req.nextUrl.searchParams.get("project") ?? ""}`);
  if (t.kind !== "local") throw new HttpError(400, "Pick a project.");
  const [p] = await t.run(() => db.select().from(schema.projects).where(eq(schema.projects.id, t.access.projectId)));
  if (!(me.role === "owner" || p.ownerId === me.id || can(me, "issues", 2))) throw new HttpError(403, "Only the project's owner can share it.");
  return { t, p };
}

export const GET = userApi(async (req, me) => {
  const { t } = await mine(req, me);
  return NextResponse.json({ shares: await t.run(() => listShares(t.access.projectId)), taskboard: bridgeOn() });
});
export const POST = userApi(async (req, me) => {
  const { t, p } = await mine(req, me);
  const b = await req.json();
  const s = await t.run(() => createShare(t.access, { id: me.id, name: me.name, email: me.email }, b.email));
  await audit(me.name, "Shared project issues", me.tenant.id, `${p.name} with ${s.email} (${s.app})`).catch(() => {});
  return NextResponse.json({ share: s, shares: await t.run(() => listShares(t.access.projectId)) });
});
export const DELETE = userApi(async (req, me) => {
  const { t } = await mine(req, me);
  await t.run(() => revokeShare(t.access, req.nextUrl.searchParams.get("share") ?? ""));
  return NextResponse.json({ shares: await t.run(() => listShares(t.access.projectId)) });
});
