import { and, eq, notInArray, sql } from "drizzle-orm";
import { currentTenantInfo, db, schema } from "@/db";
import { sendStageEmail } from "./email";
import { queueStageSync } from "./sync";
import { CLOSED_STAGES, STAGE_KEYS } from "./constants";

const C = schema.contacts;
type ContactInsert = typeof C.$inferInsert;

const FIELD_LABELS: Record<string, string> = {
  fullName: "Name", email: "Email", phone: "Mobile", outcomeReason: "Outcome reason",
  nextFollowUp: "Next follow-up", callAttempts: "Call attempts", enquirySource: "Enquiry source",
  whenToStart: "When to start", bestTimeToCall: "Best time to call", campus: "Campus",
  course: "Course", ownerId: "Owner", adCampaign: "Ad campaign", adName: "Ad name", adSet: "Ad set",
  emailOptOut: "Email opt-out", tags: "Tags", description: "Description", source: "Source",
  location: "Location", gclid: "GCLID", metaLeadId: "Meta lead ID", formName: "Form",
};

export const EDITABLE_FIELDS = [
  "fullName", "firstName", "lastName", "email", "phone", "emailOptOut", "stage", "outcomeReason",
  "nextFollowUp", "recentContactAt", "callAttempts", "source", "enquirySource", "course", "whenToStart",
  "bestTimeToCall", "campus", "location", "description", "tags", "adCampaign", "adSet", "adName",
  "formName", "ownerId", "gclid", "metaLeadId",
] as const;

function clean(patch: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of EDITABLE_FIELDS) {
    if (!(k in patch)) continue;
    let v = patch[k];
    if (v === "" || v === undefined) v = null;
    if ((k === "nextFollowUp" || k === "recentContactAt") && v) v = new Date(v as string);
    if (k === "callAttempts") v = Math.max(0, Number(v) || 0);
    if (k === "tags") v = Array.isArray(v) ? v.map(String).filter(Boolean) : [];
    if (k === "emailOptOut") v = Boolean(v);
    if (k === "fullName" && !v) continue;
    out[k] = v;
  }
  return out as Partial<ContactInsert>;
}

const norm = (v: unknown) => (v instanceof Date ? v.getTime() : v ?? null);
const same = (a: unknown, b: unknown) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

export async function getContactWithOwner(id: string) {
  return db.query.contacts.findFirst({ where: eq(C.id, id), with: { owner: { columns: schema.OWNER_COLUMNS } } });
}

/**
 * Single entry point for every contact edit. Records activity, stamps
 * "Stage updated", and fires the stage email + ad-platform sync.
 */
export async function updateContact(id: string, rawPatch: Record<string, unknown>, actor = "You") {
  const before = await getContactWithOwner(id);
  if (!before) throw new Error("Contact not found");
  const patch = clean(rawPatch);
  if (patch.stage && !STAGE_KEYS.includes(patch.stage)) throw new Error("Unknown stage");

  const data: Partial<ContactInsert> = { ...patch };
  const stageChanged = patch.stage !== undefined && patch.stage !== before.stage;
  if (stageChanged) {
    data.stageUpdatedAt = new Date();
    if (patch.stage === "Enrolled" && !("outcomeReason" in patch)) data.outcomeReason = "Enrolled";
    if (patch.stage === "Not interested" && !("outcomeReason" in patch) && (!before.outcomeReason || before.outcomeReason === "Enrolled"))
      data.outcomeReason = "Not interested";
    if (CLOSED_STAGES.includes(patch.stage!) && !("nextFollowUp" in patch)) data.nextFollowUp = null;
  }
  if (patch.fullName && !patch.firstName) {
    const parts = String(patch.fullName).trim().split(/\s+/);
    data.firstName = parts[0];
    data.lastName = parts.slice(1).join(" ") || null;
  }

  if (Object.keys(data).length) await db.update(C).set(data).where(eq(C.id, id));
  const after = (await getContactWithOwner(id))!;

  const acts: (typeof schema.activities.$inferInsert)[] = [];
  if (stageChanged) acts.push({ contactId: id, type: "stage", actor, title: `Stage changed to ${after.stage}`, detail: `From ${before.stage}` });

  const skip = ["stage", "firstName", "lastName", "recentContactAt", "stageUpdatedAt"];
  const changed = Object.keys(data).filter(
    (k) => !skip.includes(k) && !same((before as Record<string, unknown>)[k], (after as Record<string, unknown>)[k]),
  );
  if (changed.length) {
    const describe = (k: string) => {
      if (k === "ownerId") return `Owner → ${after.owner?.name ?? "Unassigned"}`;
      const v = (after as Record<string, unknown>)[k];
      const shown = v instanceof Date ? v.toLocaleDateString("en-AU") : Array.isArray(v) ? v.join(", ") || "—" : v === null ? "—" : String(v);
      return `${FIELD_LABELS[k] ?? k} → ${shown}`;
    };
    acts.push({
      contactId: id, type: "field", actor,
      title: changed.length === 1 ? describe(changed[0]) : `Updated ${changed.length} fields`,
      detail: changed.length > 1 ? changed.map(describe).join("\n") : null,
    });
  }
  if (acts.length) await db.insert(schema.activities).values(acts);

  if (stageChanged) {
    await sendStageEmail(id, after.stage, actor);
    await queueStageSync(after, after.stage);
  }
  return after;
}

/** Quick "Log call" — bumps attempts, stamps recent contact, optionally moves stage. */
export async function logCall(
  id: string,
  input: { stage?: string; outcomeReason?: string; nextFollowUp?: string | null; note?: string; label?: string },
  actor = "You",
) {
  const [c] = await db
    .update(C)
    .set({ callAttempts: sql`${C.callAttempts} + 1`, recentContactAt: new Date() })
    .where(eq(C.id, id))
    .returning({ callAttempts: C.callAttempts });
  if (!c) throw new Error("Contact not found");
  await db.insert(schema.activities).values({
    contactId: id, type: "call", actor,
    title: `Call #${c.callAttempts}${input.label ? ` — ${input.label}` : ""}`,
    detail: input.note || null,
  });
  if (input.note?.trim()) await db.insert(schema.notes).values({ contactId: id, body: input.note.trim(), author: actor });
  const [ct] = await db.select({ phone: C.phone }).from(C).where(eq(C.id, id));
  await db.insert(schema.calls).values({
    contactId: id, memberId: currentTenantInfo()?.user?.id ?? null, direction: "outbound", toNumber: ct?.phone ?? null,
    outcome: input.label ?? null, summary: input.note?.trim() || null, provider: "manual",
  });

  const patch: Record<string, unknown> = {};
  if (input.stage) patch.stage = input.stage;
  if (input.outcomeReason) patch.outcomeReason = input.outcomeReason;
  if (input.nextFollowUp !== undefined) patch.nextFollowUp = input.nextFollowUp;
  return updateContact(id, patch, actor);
}

/** Least-loaded active team member (round robin by open leads). */
export async function pickOwner() {
  const rows = await db
    .select({ id: schema.teamMembers.id, open: sql<number>`count(${C.id})::int` })
    .from(schema.teamMembers)
    .leftJoin(C, and(eq(C.ownerId, schema.teamMembers.id), notInArray(C.stage, CLOSED_STAGES)))
    .where(eq(schema.teamMembers.active, true))
    .groupBy(schema.teamMembers.id)
    .orderBy(sql`count(${C.id})`);
  return rows[0]?.id ?? null;
}
