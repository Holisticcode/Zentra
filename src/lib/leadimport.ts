// Lead uploader (server side). Runs inside the company's request, so row-level security applies.
import { eq } from "drizzle-orm";
import { db, savepoint, schema } from "@/db";
import { OUTCOME_REASONS, STAGE_KEYS } from "./constants";
import { HttpError } from "./errors";
import { LEAD_FIELDS, isExcelDamaged, type DateOrder, type ImportOptions, type ImportResult, type ImportRow } from "./leadimport-shared";

const C = schema.contacts, M = schema.teamMembers;
const lc = (s?: string | null) => (s ?? "").trim().toLowerCase();
const clean = (s?: string | null) => (s ?? "").trim() || null;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Reads a date in the file's order (local business time). `dateOnly` values get a 9:00 am time. */
export function parseDate(v: string | undefined, order: DateOrder, dateOnlyHour = 0): { date: Date | null; bad: boolean } {
  const s = (v ?? "").trim();
  if (!s) return { date: null, bad: false };
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    const [day, month] = order === "dmy" ? [a, b] : [b, a];
    let year = Number(m[3]); if (year < 100) year += 2000;
    let h = m[4] !== undefined ? Number(m[4]) : dateOnlyHour;
    if (m[7]) { const pm = m[7].toLowerCase() === "pm"; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
    if (month < 1 || month > 12 || day < 1 || day > 31 || h > 23) return { date: null, bad: true };
    const d = new Date(year, month - 1, day, h, Number(m[5] ?? 0), Number(m[6] ?? 0));
    return d.getMonth() === month - 1 ? { date: d, bad: false } : { date: null, bad: true };
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/);   // 2026-11-12 or 2026-11-12 14:05 (Excel files)
  if (m) return { date: new Date(+m[1], +m[2] - 1, +m[3], m[4] !== undefined ? +m[4] : dateOnlyHour, m[5] !== undefined ? +m[5] : 0), bad: false };
  m = s.match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})(?:,? (\d{1,2}):(\d{2})\s*([AaPp][Mm])?)?$/);   // "Nov 11, 2026 12:13 PM"
  if (m && MONTHS.includes(m[1].toLowerCase())) {
    let h = m[4] !== undefined ? Number(m[4]) : dateOnlyHour;
    if (m[6]) { const pm = m[6].toLowerCase() === "pm"; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
    return { date: new Date(+m[3], MONTHS.indexOf(m[1].toLowerCase()), +m[2], h, Number(m[5] ?? 0)), bad: false };
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? { date: null, bad: true } : { date: d, bad: false };
}

/** Mobile in international form (+61…), using the company's country code for local numbers. */
export function normalizePhone(raw: string | undefined, dial: string): { phone: string | null; damaged: boolean } {
  const s = (raw ?? "").trim();
  if (!s) return { phone: null, damaged: false };
  if (isExcelDamaged(s)) return { phone: null, damaged: true };
  const plus = s.startsWith("+");
  let d = s.replace(/\D/g, "");
  if (!d) return { phone: null, damaged: false };
  if (plus) return { phone: `+${d}`, damaged: false };
  if (d.startsWith("00")) return { phone: `+${d.slice(2)}`, damaged: false };
  if (d.startsWith(dial) && d.length >= dial.length + 8) return { phone: `+${d}`, damaged: false };
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length <= 10) return { phone: `+${dial}${d}`, damaged: false };
  return { phone: `+${d}`, damaged: false };   // already includes another country's code
}

const last9 = (p?: string | null) => (p ?? "").replace(/\D/g, "").slice(-9);

/** Source from the file, or worked out from where the enquiry came from. */
function sourceOf(f: Record<string, string>) {
  const s = lc(f.source || f.enquirySource);
  if (/meta|facebook|instagram|fb\b/.test(s)) return "Meta";
  if (/google|pmax|adwords/.test(s)) return "Google";
  if (/walk/.test(s)) return "Walk-in";
  if (/website|web form|landing/.test(s)) return "Website";
  if (/referr/.test(s)) return "Referral";
  if (f.source?.trim()) return f.source.trim();
  if (f.metaLeadId?.trim() && !isExcelDamaged(f.metaLeadId)) return "Meta";
  return "Import";
}

const STAGE_ALIASES: Record<string, string> = { "not contacted": "New", "not called": "New", new: "New", lost: "Not interested", won: "Enrolled", "closed won": "Enrolled", "closed lost": "Not interested" };

/**
 * Creates or updates leads from mapped rows. Matching an existing lead: record ID, then Meta lead ID,
 * then email, then mobile (last 9 digits). With `dryRun` nothing is written; the result says what would happen.
 */
export async function importLeads(rows: ImportRow[], opt: ImportOptions, ctx: { canAddEmployees: boolean; dryRun: boolean; actor: string }): Promise<ImportResult> {
  if (!Array.isArray(rows) || rows.length > 10000) throw new HttpError(400, "Upload up to 10,000 rows at a time.");
  const res: ImportResult = { created: 0, updated: 0, unchanged: 0, skipped: 0, newEmployees: [], problems: [] };
  const problem = (r: ImportRow, name: string, message: string) => { if (res.problems.length < 300) res.problems.push({ line: r.line, name, message }); };
  const [settings] = await db.select({ dialCode: schema.settings.dialCode }).from(schema.settings);
  const dial = (settings?.dialCode ?? "61").replace(/\D/g, "") || "61";

  // Everything needed to find existing leads, loaded once.
  const existing = await db.select({ id: C.id, externalId: C.externalId, metaLeadId: C.metaLeadId, email: C.email, phone: C.phone, fullName: C.fullName }).from(C);
  const byExt = new Map<string, string>(), byMeta = new Map<string, string>(), byEmail = new Map<string, string>(), byPhone = new Map<string, string>();
  const extOf = new Map<string, string | null>(), nameOf = new Map<string, string>();
  const index = (c: { id: string; externalId: string | null; metaLeadId: string | null; email: string | null; phone: string | null; fullName?: string }) => {
    extOf.set(c.id, c.externalId ?? extOf.get(c.id) ?? null);
    if (c.fullName) nameOf.set(c.id, c.fullName);
    if (c.externalId) byExt.set(c.externalId, c.id);
    if (c.metaLeadId) byMeta.set(c.metaLeadId, c.id);
    if (c.email) byEmail.set(lc(c.email), c.id);
    if (last9(c.phone).length === 9) byPhone.set(last9(c.phone), c.id);
  };
  existing.forEach(index);

  // Owners: chosen on the matching screen.
  const members = await db.select({ id: M.id, name: M.name }).from(M);
  // Outcome reasons are matched to the company's Master data list (and the built-in ones), ignoring case.
  const outcomeNames = [...(await db.select({ name: schema.masterItems.name }).from(schema.masterItems).where(eq(schema.masterItems.kind, "lead_outcome"))).map((x) => x.name), ...OUTCOME_REASONS];
  const ownerIds = new Map<string, string | null>();
  for (const [name, choice] of Object.entries(opt.owners ?? {})) {
    if (choice === "__new") {
      const hit = members.find((m) => lc(m.name) === lc(name));
      if (hit) { ownerIds.set(lc(name), hit.id); continue; }
      if (!ctx.canAddEmployees) { ownerIds.set(lc(name), null); continue; }
      res.newEmployees.push(name.trim());
      if (ctx.dryRun) { ownerIds.set(lc(name), "__pending"); continue; }
      const [m] = await db.insert(M).values({ name: name.trim(), canLogin: false }).returning({ id: M.id, name: M.name });
      members.push(m); ownerIds.set(lc(name), m.id);
    } else ownerIds.set(lc(name), choice && members.some((m) => m.id === choice) ? choice : null);
  }

  for (const r of rows) {
    const f = Object.fromEntries(Object.entries(r.fields ?? {}).map(([k, v]) => [k, String(v ?? "").trim()]));
    const name = f.fullName || [f.firstName, f.lastName].filter(Boolean).join(" ") || f.email || f.phone;
    if (!name || name === ".") {
      if (!f.phone && !f.email) { res.skipped++; problem(r, name || "(blank)", "No name, mobile or email — skipped."); continue; }
    }
    const display = name && name !== "." ? name : f.phone || f.email;
    try {
      const custom: Record<string, string> = {};
      if (opt.keepExtras) for (const [k, v] of Object.entries(r.extras ?? {})) if (String(v ?? "").trim()) custom[k] = String(v).trim();

      const ph = normalizePhone(f.phone, dial);
      if (ph.damaged) { problem(r, display, `Mobile was saved by Excel as ${f.phone} and its digits are lost. Imported without a mobile — add it in Zentra.`); custom["Mobile as exported (damaged)"] = f.phone; }
      const metaLeadId = f.metaLeadId && !isExcelDamaged(f.metaLeadId) ? f.metaLeadId : null;
      const email = clean(f.email)?.toLowerCase() ?? null;
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problem(r, display, `Email "${f.email}" doesn't look valid; kept as it is.`);

      const date = (k: string, hour = 0) => {
        const p = parseDate(f[k], opt.dateOrder, hour);
        if (p.bad) problem(r, display, `Couldn't read "${f[k]}" as a date (${k === "nextFollowUp" ? "next follow-up" : k}); left empty.`);
        return p.date;
      };
      let stage: string | null = null;
      if (f.stage) {
        stage = STAGE_KEYS.find((s) => lc(s) === lc(f.stage)) ?? STAGE_ALIASES[lc(f.stage)] ?? null;
        if (!stage) { stage = "Contacted"; problem(r, display, `Stage "${f.stage}" isn't one of Zentra's stages; set to Contacted.`); }
      }
      const outcome = f.outcomeReason ? outcomeNames.find((o) => lc(o) === lc(f.outcomeReason)) ?? f.outcomeReason : null;
      const ownerKey = lc(f.owner);
      const ownerId = f.owner ? ownerIds.get(ownerKey) : undefined;
      const tags = f.tags ? [...new Set(f.tags.split(/[;,]/).map((t) => t.trim()).filter(Boolean))] : null;

      const data: Partial<typeof C.$inferInsert> = {};
      const set = <K extends keyof typeof C.$inferInsert>(k: K, v: (typeof C.$inferInsert)[K] | null | undefined) => { if (v !== null && v !== undefined && v !== "") data[k] = v; };
      set("fullName", display);
      if (f.firstName || f.lastName) { set("firstName", clean(f.firstName)); set("lastName", clean(f.lastName)); }
      set("email", email); set("phone", ph.phone); set("externalId", clean(f.externalId)); set("metaLeadId", metaLeadId);
      set("stage", stage); set("outcomeReason", outcome);
      set("nextFollowUp", date("nextFollowUp", 9)); set("recentContactAt", date("recentContactAt")); set("stageUpdatedAt", date("stageUpdatedAt"));
      if (f.callAttempts && Number.isFinite(Number(f.callAttempts))) data.callAttempts = Math.max(0, Math.round(Number(f.callAttempts)));
      set("enquirySource", clean(f.enquirySource)); set("course", clean(f.course)); set("whenToStart", clean(f.whenToStart));
      set("bestTimeToCall", clean(f.bestTimeToCall)); set("campus", clean(f.campus)); set("location", clean(f.location));
      set("adCampaign", clean(f.adCampaign)); set("adSet", clean(f.adSet)); set("adName", clean(f.adName)); set("formName", clean(f.formName));
      set("description", clean(f.description));
      if (f.emailOptOut) data.emailOptOut = /^(yes|true|1|y)$/i.test(f.emailOptOut);
      if (ownerId && ownerId !== "__pending") data.ownerId = ownerId;
      const createdAt = date("createdAt");

      // Already in Zentra (or earlier in this file)? The record ID decides first. A lead found only by
      // email / mobile that belongs to a different record in the source stays a separate lead, as in the file.
      const ext = clean(f.externalId);
      let matchId: string | null = (ext && byExt.get(ext)) || null;
      if (!matchId) {
        const near = (metaLeadId && byMeta.get(metaLeadId)) || (email && byEmail.get(email)) || (last9(ph.phone).length === 9 && byPhone.get(last9(ph.phone))) || null;
        if (near && ext && extOf.get(near) && extOf.get(near) !== ext) {
          problem(r, display, `Same ${email && byEmail.get(email) === near ? "email" : "mobile"} as “${nameOf.get(near) ?? "another lead"}” but a different record in your file — kept as a separate lead. Merge them in Zentra if they're the same person.`);
        } else matchId = near;
      }
      if (matchId?.startsWith("new:")) {   // dry run: a lead this file would already have created
        if (opt.existing === "skip") res.skipped++; else res.updated++;
        continue;
      }
      if (matchId) {
        if (opt.existing === "skip") { res.skipped++; continue; }
        const [cur] = await db.select().from(C).where(eq(C.id, matchId));
        if (!cur) { res.skipped++; continue; }
        const changes: Partial<typeof C.$inferInsert> = {};
        for (const [k, v] of Object.entries(data) as [keyof typeof C.$inferInsert, unknown][]) {
          const now = (cur as Record<string, unknown>)[k];
          const same = v instanceof Date ? now instanceof Date && now.getTime() === v.getTime() : String(now ?? "") === String(v ?? "");
          if (!same) (changes as Record<string, unknown>)[k] = v;
        }
        if (tags) { const merged = [...new Set([...(cur.tags ?? []), ...tags])]; if (merged.length !== cur.tags.length) changes.tags = merged; }
        const mergedCustom = { ...(cur.customFields ?? {}), ...custom };
        if (JSON.stringify(mergedCustom) !== JSON.stringify(cur.customFields ?? {})) changes.customFields = mergedCustom;
        if ("externalId" in changes && cur.externalId) delete changes.externalId;   // never re-point a lead to another record
        if (!Object.keys(changes).length) { res.unchanged++; continue; }
        if (!ctx.dryRun) await savepoint(async () => {
          await db.update(C).set(changes).where(eq(C.id, matchId));
          await db.insert(schema.activities).values({ contactId: matchId, type: "field", title: `Updated from ${opt.fileName || "an uploaded file"}`, actor: ctx.actor,
            detail: Object.keys(changes).map((k) => LEAD_FIELDS.find((x) => x.key === k)?.label ?? (k === "customFields" ? "Extra details" : k)).join(", ") });
        });
        res.updated++;
        index({ id: matchId, externalId: cur.externalId ?? data.externalId ?? null, metaLeadId: data.metaLeadId ?? cur.metaLeadId, email: data.email ?? cur.email, phone: data.phone ?? cur.phone, fullName: cur.fullName });
      } else {
        if (!ctx.dryRun) {
          const parts = display.split(/\s+/);
          const [c] = await savepoint(() => db.insert(C).values({
            firstName: parts[0], lastName: parts.slice(1).join(" ") || null, ...data, fullName: display,
            stage: data.stage ?? "New", source: sourceOf(f), tags: tags ?? [], customFields: custom,
            stageUpdatedAt: data.stageUpdatedAt ?? createdAt ?? new Date(), createdAt: createdAt ?? new Date(),
          } as typeof C.$inferInsert).returning());
          await db.insert(schema.activities).values({ contactId: c.id, type: "created", title: `Imported from ${opt.fileName || "an uploaded file"}`, actor: ctx.actor });
          index(c);
        } else index({ id: `new:${r.line}`, externalId: data.externalId ?? null, metaLeadId: data.metaLeadId ?? null, email: data.email ?? null, phone: data.phone ?? null, fullName: display });
        res.created++;
      }
    } catch (e) {
      res.skipped++;
      const msg = e instanceof Error ? e.message : String(e);
      problem(r, display, /unique|duplicate/i.test(msg) ? "Another lead already has this record ID — skipped." : `Couldn't import: ${msg.split("\n")[0]}`);
    }
  }
  return res;
}
