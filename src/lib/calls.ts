import { and, eq, ilike, or, sql } from "drizzle-orm";
import { db, savepoint, schema } from "@/db";
import { HttpError } from "./errors";

export type CallInput = {
  contactId?: string | null; phone?: string | null; memberId?: string | null; agentEmail?: string | null;
  direction?: string; fromNumber?: string | null; toNumber?: string | null;
  startedAt?: string | Date | null; durationSec?: number; outcome?: string | null;
  recordingUrl?: string | null; summary?: string | null; provider?: string; externalId?: string | null;
};

const digits = (p?: string | null) => (p ?? "").replace(/\D/g, "");

/** Finds a lead by phone, comparing the last 9 digits so +61 / 0 prefixes still match. */
export async function contactByPhone(phone?: string | null) {
  const d = digits(phone);
  if (d.length < 6) return null;
  const tail = d.slice(-9);
  const C = schema.contacts;
  const [c] = await db.select({ id: C.id, ownerId: C.ownerId }).from(C)
    .where(sql`right(regexp_replace(coalesce(${C.phone}, ''), '\\D', '', 'g'), 9) = ${tail}`).limit(1);
  return c ?? null;
}

/** Records a call (from an integration, an AI calling agent or "Log call"), and updates the lead. */
export async function recordCall(input: CallInput, actor = "System") {
  const M = schema.teamMembers, C = schema.contacts;
  let contactId = input.contactId ?? null;
  let ownerId: string | null = null;
  if (!contactId) {
    const c = await contactByPhone(input.direction === "inbound" ? input.fromNumber ?? input.phone : input.toNumber ?? input.phone);
    contactId = c?.id ?? null; ownerId = c?.ownerId ?? null;
  }
  let memberId = input.memberId ?? null;
  if (!memberId && input.agentEmail) {
    const [m] = await db.select({ id: M.id }).from(M).where(ilike(M.email, input.agentEmail.trim()));
    memberId = m?.id ?? null;
  }
  memberId ??= ownerId;
  const startedAt = input.startedAt ? new Date(input.startedAt) : new Date();
  if (isNaN(startedAt.getTime())) throw new HttpError(400, "startedAt isn't a valid date.");

  const values = {
    contactId, memberId, direction: input.direction === "inbound" ? "inbound" : "outbound",
    fromNumber: input.fromNumber ?? null, toNumber: input.toNumber ?? input.phone ?? null,
    startedAt, durationSec: Math.max(0, Math.round(Number(input.durationSec) || 0)),
    outcome: input.outcome ?? null, recordingUrl: input.recordingUrl ?? null, summary: input.summary ?? null,
    provider: (input.provider || "manual").slice(0, 40), externalId: input.externalId ?? null,
  };
  const Calls = schema.calls;
  if (values.externalId) {
    const [dup] = await db.select({ id: Calls.id }).from(Calls).where(and(eq(Calls.provider, values.provider), eq(Calls.externalId, values.externalId)));
    if (dup) {
      await db.update(Calls).set(values).where(eq(Calls.id, dup.id));
      return { id: dup.id, contactId, duplicate: true };
    }
  }
  const [row] = await savepoint(() => db.insert(Calls).values(values).returning({ id: Calls.id }));
  if (contactId && values.provider !== "manual") {
    await db.update(C).set({ callAttempts: sql`${C.callAttempts} + 1`, recentContactAt: startedAt }).where(eq(C.id, contactId));
    const mins = Math.floor(values.durationSec / 60), secs = values.durationSec % 60;
    await db.insert(schema.activities).values({
      contactId, type: "call", actor,
      title: `${values.direction === "inbound" ? "Inbound" : "Outbound"} call · ${mins}m ${secs}s${values.outcome ? ` · ${values.outcome}` : ""}`,
      detail: values.summary ?? (values.recordingUrl ? `Recording: ${values.recordingUrl}` : null),
    });
  }
  return { id: row.id, contactId, duplicate: false };
}

export function phoneOrEmail(q: { phone?: string | null; email?: string | null }) {
  const C = schema.contacts;
  const conds = [q.email ? ilike(C.email, q.email.trim()) : undefined, q.phone ? sql`right(regexp_replace(coalesce(${C.phone}, ''), '\\D', '', 'g'), 9) = ${digits(q.phone).slice(-9)}` : undefined].filter(Boolean);
  return conds.length ? or(...conds) : undefined;
}
