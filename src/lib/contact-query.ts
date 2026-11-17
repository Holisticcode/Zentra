import { and, asc, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { schema } from "@/db";
import { CLOSED_STAGES } from "./constants";

const C = schema.contacts;

export type ContactFilters = {
  q?: string; stage?: string; outcome?: string; source?: string; owner?: string;
  followup?: string; created?: string; sort?: string; dir?: string; page?: string; per?: string;
};

export function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export function endOfDay(d = new Date()) { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; }
export function startOfWeek(d = new Date()) {
  const x = startOfDay(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); return x;
}
export function startOfMonth(d = new Date()) { return new Date(d.getFullYear(), d.getMonth(), 1); }

const like = (v: string) => `%${v.replace(/[%_\\]/g, "\\$&")}%`;

export function buildWhere(f: ContactFilters): SQL | undefined {
  const w: (SQL | undefined)[] = [];
  if (f.q?.trim()) {
    const q = f.q.trim();
    w.push(or(
      ilike(C.fullName, like(q)), ilike(C.email, like(q)),
      ilike(sql`replace(${C.phone}, ' ', '')`, like(q.replace(/\s/g, ""))),
      ilike(C.adCampaign, like(q)), ilike(C.course, like(q)),
    ));
  }
  if (f.stage) w.push(inArray(C.stage, f.stage.split(",")));
  if (f.outcome) w.push(f.outcome === "none" ? isNull(C.outcomeReason) : eq(C.outcomeReason, f.outcome));
  if (f.source) w.push(inArray(C.source, f.source.split(",")));
  if (f.owner) w.push(f.owner === "none" ? isNull(C.ownerId) : eq(C.ownerId, f.owner));

  const open = notInArray(C.stage, CLOSED_STAGES);
  if (f.followup === "today") w.push(open, gte(C.nextFollowUp, startOfDay()), lte(C.nextFollowUp, endOfDay()));
  if (f.followup === "overdue") w.push(open, lt(C.nextFollowUp, startOfDay()));
  if (f.followup === "due") w.push(open, lte(C.nextFollowUp, endOfDay()));
  if (f.followup === "upcoming") w.push(open, gt(C.nextFollowUp, endOfDay()));
  if (f.followup === "open") w.push(open, isNotNull(C.nextFollowUp));
  if (f.followup === "uncalled") w.push(eq(C.stage, "New"), eq(C.callAttempts, 0));

  if (f.created === "today") w.push(gte(C.createdAt, startOfDay()));
  if (f.created === "week") w.push(gte(C.createdAt, startOfWeek()));
  if (f.created === "month") w.push(gte(C.createdAt, startOfMonth()));
  if (f.created === "30d") w.push(gte(C.createdAt, new Date(Date.now() - 30 * 86400000)));
  if (f.created === "enrolled-month") w.push(eq(C.stage, "Enrolled"), gte(C.stageUpdatedAt, startOfMonth()));

  const parts = w.filter(Boolean) as SQL[];
  return parts.length ? and(...parts) : undefined;
}

const SORTABLE = {
  fullName: C.fullName, createdAt: C.createdAt, stage: C.stage, nextFollowUp: C.nextFollowUp,
  recentContactAt: C.recentContactAt, callAttempts: C.callAttempts, outcomeReason: C.outcomeReason, source: C.source,
} as const;

export function buildOrder(f: ContactFilters): SQL[] {
  const col = SORTABLE[(f.sort ?? "") as keyof typeof SORTABLE] ?? C.createdAt;
  const dir = f.dir === "asc" ? "asc" : "desc";
  return [dir === "asc" ? sql`${col} asc nulls last` : sql`${col} desc nulls last`, asc(C.id)];
}
export { desc };
