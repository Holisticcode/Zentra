import { db, schema } from "@/db";

export type Note = { kind: string; title: string; body?: string | null; link?: string | null; dedupeKey?: string | null };

/** In-app notification for each person (skips repeats with the same dedupeKey). Runs inside withTenant. */
export async function notify(memberIds: (string | null | undefined)[], n: Note) {
  const ids = [...new Set(memberIds.filter((x): x is string => !!x))];
  if (!ids.length) return;
  await db.insert(schema.notifications).values(ids.map((memberId) => ({
    memberId, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 500) ?? null, link: n.link ?? null, dedupeKey: n.dedupeKey ?? null,
  }))).onConflictDoNothing();
}
