import { and, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { todayISO } from "./licence";

const A = schema.attendance;
const GAP = 5 * 60; // longer silence than this = the app wasn't open; not counted as worked or away

/** Heartbeat from an open Zentra tab (every ~30s). Builds the day's sign-in, worked and away time. */
export async function heartbeat(memberId: string, state: "active" | "idle") {
  const day = todayISO();
  const now = new Date();
  const [row] = await db.select().from(A).where(and(eq(A.memberId, memberId), eq(A.day, day)));
  if (!row) {
    await db.insert(A).values({ memberId, day, signedInAt: now, lastSeenAt: now, lastState: state }).onConflictDoNothing();
    return;
  }
  const delta = Math.round((now.getTime() - row.lastSeenAt.getTime()) / 1000);
  const counted = delta > 0 && delta <= GAP ? delta : 0;
  await db.update(A).set({
    lastSeenAt: now, lastState: state, signedOutAt: null,
    workedSec: row.lastState === "active" ? sql`${A.workedSec} + ${counted}` : A.workedSec,
    awaySec: row.lastState === "idle" ? sql`${A.awaySec} + ${counted}` : A.awaySec,
  }).where(and(eq(A.memberId, memberId), eq(A.day, day)));
}

export async function signOutToday(memberId: string) {
  await db.update(A).set({ signedOutAt: new Date() }).where(and(eq(A.memberId, memberId), eq(A.day, todayISO())));
}

export type Presence = "online" | "away" | "offline";
export function presenceOf(lastSeenAt: Date | null | undefined, lastState: string | null | undefined, signedOut: boolean): Presence {
  if (!lastSeenAt || signedOut) return "offline";
  if (Date.now() - lastSeenAt.getTime() > 150_000) return "offline";
  return lastState === "idle" ? "away" : "online";
}

export function weekStartISO() {
  const d = new Date(todayISO() + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Worked/away seconds since Monday, per person. */
export async function weekTotals() {
  return db.select({ memberId: A.memberId, worked: sql<number>`sum(${A.workedSec})::int`, away: sql<number>`sum(${A.awaySec})::int` })
    .from(A).where(gte(A.day, weekStartISO())).groupBy(A.memberId);
}
