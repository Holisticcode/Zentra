import { NextResponse } from "next/server";
import { and, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { tenantApi } from "@/lib/auth";
import { heartbeat } from "@/lib/attendance";
import { myRunningTimer } from "@/lib/tasks";

/** Called every ~30s by every open tab: records attendance and returns unread counts + new notifications. */
export const POST = tenantApi(async (req, me) => {
  const b = await req.json().catch(() => ({}));
  if (!me.id) return NextResponse.json({ unreadMessages: 0, unreadNotifications: 0, fresh: [] });
  await heartbeat(me.id, b.state === "idle" ? "idle" : "active");
  const N = schema.notifications, CM = schema.channelMembers, Msg = schema.messages;
  const since = b.since ? new Date(b.since) : new Date(Date.now() - 60_000);
  const [[{ n: unreadNotifications }], [{ n: unreadMessages }], fresh, timer] = await Promise.all([
    db.select({ n: count() }).from(N).where(and(eq(N.memberId, me.id), isNull(N.readAt))),
    db.select({ n: count() }).from(Msg)
      .innerJoin(CM, and(eq(CM.channelId, Msg.channelId), eq(CM.memberId, me.id)))
      .where(and(gt(Msg.createdAt, CM.lastReadAt), sql`${Msg.memberId} is distinct from ${me.id}`)),
    db.select().from(N).where(and(eq(N.memberId, me.id), gt(N.createdAt, isNaN(since.getTime()) ? new Date() : since))).orderBy(desc(N.createdAt)).limit(5),
    myRunningTimer(me.id),
  ]);
  return NextResponse.json({ unreadMessages, unreadNotifications, fresh, timer, now: new Date().toISOString() });
});
