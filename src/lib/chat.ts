import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Me } from "./auth";
import { HttpError } from "./errors";
import { notify } from "./notify";
import { presenceOf, type Presence } from "./attendance";
import { todayISO } from "./licence";

const Ch = schema.channels, CM = schema.channelMembers, Msg = schema.messages, M = schema.teamMembers;
export type Attachment = { id: string; name: string; size: number; mime: string | null };

/** Only members of a conversation can read or post in it. */
export async function membership(me: Me, channelId: string) {
  if (!me.id) throw new HttpError(403, "Support sessions can't use messages.");
  const [m] = await db.select().from(CM).where(and(eq(CM.channelId, channelId), eq(CM.memberId, me.id)));
  if (!m) throw new HttpError(404, "Conversation not found");
  return m;
}

/** The company-wide "General" conversation. Everyone who can sign in is in it. */
async function ensureGeneral() {
  let [g] = await db.select().from(Ch).where(eq(Ch.kind, "general"));
  if (!g) {
    [g] = await db.insert(Ch).values({ kind: "general", name: "General" }).onConflictDoNothing().returning();
    if (!g) [g] = await db.select().from(Ch).where(eq(Ch.kind, "general"));
  }
  const people = await db.select({ id: M.id }).from(M).where(eq(M.canLogin, true));
  if (people.length) await db.insert(CM).values(people.map((p) => ({ channelId: g.id, memberId: p.id }))).onConflictDoNothing();
  // People whose sign-in was switched off leave it.
  await db.delete(CM).where(and(eq(CM.channelId, g.id), sql`${CM.memberId} not in (select id from zentra_team_members where can_login)`));
  return g;
}

export type Person = { id: string; name: string; color: string; designation: string | null; presence: Presence; lastSeenAt: string | null };

/** Everyone in this company who can sign in, with whether they're online now. */
export async function listPeople(): Promise<Person[]> {
  const A = schema.attendance, MI = schema.masterItems;
  const rows = await db.select({ id: M.id, name: M.name, color: M.color, designation: MI.name, lastSeenAt: A.lastSeenAt, lastState: A.lastState, signedOutAt: A.signedOutAt })
    .from(M).leftJoin(A, and(eq(A.memberId, M.id), eq(A.day, todayISO()))).leftJoin(MI, eq(MI.id, M.designationId))
    .where(eq(M.canLogin, true)).orderBy(M.name);
  return rows.map((r) => ({
    id: r.id, name: r.name, color: r.color, designation: r.designation ?? null,
    presence: presenceOf(r.lastSeenAt, r.lastState, !!r.signedOutAt), lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
  }));
}

export async function listChannels(me: Me) {
  if (!me.id) return [];
  await ensureGeneral();
  const mine = await db.select({ c: Ch, lastReadAt: CM.lastReadAt, isAdmin: CM.isAdmin }).from(CM).innerJoin(Ch, eq(Ch.id, CM.channelId)).where(eq(CM.memberId, me.id));
  if (!mine.length) return [];
  const ids = mine.map((x) => x.c.id);
  const [members, unread, last] = await Promise.all([
    db.select({ channelId: CM.channelId, memberId: CM.memberId, isAdmin: CM.isAdmin }).from(CM).where(inArray(CM.channelId, ids)),
    db.select({ channelId: Msg.channelId, n: sql<number>`count(*)::int`, mentioned: sql<number>`count(*) filter (where ${me.id} = any(${Msg.mentions}))::int` })
      .from(Msg).innerJoin(CM, and(eq(CM.channelId, Msg.channelId), eq(CM.memberId, me.id)))
      .where(and(inArray(Msg.channelId, ids), gt(Msg.createdAt, CM.lastReadAt), sql`${Msg.memberId} is distinct from ${me.id}`)).groupBy(Msg.channelId),
    db.execute<{ channel_id: string; body: string; member_id: string | null; created_at: string; attachment: Attachment | null }>(sql`
      select distinct on (channel_id) channel_id, body, member_id, created_at, attachment from zentra_messages
      where channel_id in ${ids} order by channel_id, created_at desc`),
  ]);
  return mine.map(({ c, isAdmin }) => {
    const u = unread.find((x) => x.channelId === c.id);
    return {
      id: c.id, kind: c.kind as "direct" | "group" | "general", name: c.name, isAdmin, createdBy: c.createdBy, lastMessageAt: c.lastMessageAt ?? c.createdAt,
      memberIds: members.filter((m) => m.channelId === c.id).map((m) => m.memberId),
      unread: u?.n ?? 0, mentioned: u?.mentioned ?? 0,
      last: last.rows.find((l) => l.channel_id === c.id) ?? null,
    };
  }).sort((a, b) => (a.kind === "general" ? -1 : b.kind === "general" ? 1 : +new Date(b.lastMessageAt) - +new Date(a.lastMessageAt)));
}

export async function openDirect(me: Me, otherId: string) {
  if (!me.id || otherId === me.id) throw new HttpError(400, "Pick someone else to message.");
  const [other] = await db.select({ id: M.id }).from(M).where(and(eq(M.id, otherId), eq(M.canLogin, true)));
  if (!other) throw new HttpError(404, "Team member not found");
  const key = [me.id, otherId].sort().join(":");
  const [existing] = await db.select().from(Ch).where(eq(Ch.directKey, key));
  if (existing) return existing;
  const [c] = await db.insert(Ch).values({ kind: "direct", directKey: key, createdBy: me.id }).returning();
  await db.insert(CM).values([{ channelId: c.id, memberId: me.id }, { channelId: c.id, memberId: otherId }]);
  return c;
}

export async function createGroup(me: Me, name: string, memberIds: string[]) {
  if (!me.id) throw new HttpError(403, "Support sessions can't use messages.");
  if (!name.trim()) throw new HttpError(400, "Name the group.");
  const ids = [...new Set([me.id, ...memberIds])];
  const valid = await db.select({ id: M.id }).from(M).where(inArray(M.id, ids));
  if (valid.length !== ids.length) throw new HttpError(400, "Some of those people aren't in your team.");
  const [c] = await db.insert(Ch).values({ kind: "group", name: name.trim().slice(0, 80), createdBy: me.id }).returning();
  await db.insert(CM).values(ids.map((memberId) => ({ channelId: c.id, memberId, isAdmin: memberId === me.id })));
  return c;
}

/** Messages, plus how far each member has read (for "seen" ticks). Marks the conversation read. */
export async function readMessages(me: Me, channelId: string, after?: string) {
  await membership(me, channelId);
  const afterDate = after ? new Date(after) : null;
  const rows = afterDate && !isNaN(afterDate.getTime())
    ? await db.select().from(Msg).where(and(eq(Msg.channelId, channelId), gt(Msg.createdAt, afterDate))).orderBy(Msg.createdAt).limit(200)
    : (await db.select().from(Msg).where(eq(Msg.channelId, channelId)).orderBy(desc(Msg.createdAt)).limit(200)).reverse();
  await db.update(CM).set({ lastReadAt: sql`greatest(${CM.lastReadAt}, now())` }).where(and(eq(CM.channelId, channelId), eq(CM.memberId, me.id!)));
  const reads = await db.select({ memberId: CM.memberId, lastReadAt: CM.lastReadAt }).from(CM).where(eq(CM.channelId, channelId));
  return { messages: rows, reads };
}

export async function postMessage(me: Me, channelId: string, body: string, opts: { mentions?: string[]; attachment?: Attachment | null } = {}) {
  await membership(me, channelId);
  const text = body.trim();
  if (!text && !opts.attachment) throw new HttpError(400, "Write a message first.");
  if (text.length > 5000) throw new HttpError(400, "That message is too long.");
  // Only people in this conversation can be mentioned.
  const asked = [...new Set((opts.mentions ?? []).filter((x) => typeof x === "string" && x !== me.id))].slice(0, 50);
  const mentions = asked.length
    ? (await db.select({ id: CM.memberId }).from(CM).where(and(eq(CM.channelId, channelId), inArray(CM.memberId, asked)))).map((r) => r.id)
    : [];
  const [m] = await db.insert(Msg).values({ channelId, memberId: me.id, body: text, attachment: opts.attachment ?? null, mentions }).returning();
  await db.update(Ch).set({ lastMessageAt: m.createdAt }).where(eq(Ch.id, channelId));
  await db.update(CM).set({ lastReadAt: m.createdAt }).where(and(eq(CM.channelId, channelId), eq(CM.memberId, me.id!)));
  if (mentions.length) {
    const [c] = await db.select({ kind: Ch.kind, name: Ch.name }).from(Ch).where(eq(Ch.id, channelId));
    await notify(mentions, {
      kind: "mention", title: `${me.name} mentioned you${c.kind === "direct" ? "" : ` in ${c.name ?? "a group"}`}`,
      body: text || opts.attachment?.name || null, link: `/messages?c=${channelId}`,
    });
  }
  return m;
}

export async function updateGroup(me: Me, channelId: string, b: { name?: string; add?: string[]; remove?: string[] }) {
  const mem = await membership(me, channelId);
  const [c] = await db.select().from(Ch).where(eq(Ch.id, channelId));
  if (c.kind !== "group") throw new HttpError(400, c.kind === "general" ? "General always includes everyone in the company." : "Direct conversations can't be changed.");
  if (!mem.isAdmin) throw new HttpError(403, "Only the group's admins can change it.");
  if (b.name?.trim()) await db.update(Ch).set({ name: b.name.trim().slice(0, 80) }).where(eq(Ch.id, channelId));
  if (b.add?.length) {
    const valid = await db.select({ id: M.id }).from(M).where(and(inArray(M.id, b.add), eq(M.canLogin, true)));
    if (valid.length) await db.insert(CM).values(valid.map((v) => ({ channelId, memberId: v.id }))).onConflictDoNothing();
  }
  if (b.remove?.length) await db.delete(CM).where(and(eq(CM.channelId, channelId), inArray(CM.memberId, b.remove.filter((x) => x !== me.id))));
}

export async function leaveGroup(me: Me, channelId: string) {
  await membership(me, channelId);
  const [c] = await db.select({ kind: Ch.kind }).from(Ch).where(eq(Ch.id, channelId));
  if (c?.kind !== "group") throw new HttpError(400, "You can only leave groups.");
  await db.delete(CM).where(and(eq(CM.channelId, channelId), eq(CM.memberId, me.id!)));
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(CM).where(eq(CM.channelId, channelId));
  if (n === 0) await db.delete(Ch).where(eq(Ch.id, channelId));
}
