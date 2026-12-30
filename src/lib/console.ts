// Holistic Console connector (same API in every Holistic app; see the console's docs/CONNECTOR.md).
// Off (404) until CONSOLE_SECRET is set. Every call is signed by the console with that secret.
import crypto from "node:crypto";
import { asc, eq, sql } from "drizzle-orm";
import { asSystem, db, schema, withTenant } from "@/db";
import { HttpError, audit } from "@/lib/auth";
import { resetUserPassword, revealUserPassword, userByEmail } from "@/lib/identity";
import { verifyPassword } from "@/lib/password";
import { createLicence, validateLicence } from "@/lib/provision";
import { getLicence, listLicences } from "@/lib/platform";
import { isFrequency, recordManualPayment } from "@/lib/billing";
import { isPaused, todayISO } from "@/lib/licence";

type D = Record<string, any>;
const T = schema.tenants;
const SECRET = () => { const s = process.env.CONSOLE_SECRET || ""; return s.length >= 32 ? s : ""; };
export const enabled = () => !!SECRET();
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const s = (v: unknown, n = 200) => String(v ?? "").trim().slice(0, n);
export const ACTOR = "Holistic Console";

// ------------------------------------------------------------------ signing
const hmac = (msg: string) => crypto.createHmac("sha256", SECRET()).update(msg).digest("hex");
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
export function signedOk(method: string, pathWithQuery: string, body: string, time: string | null, sign: string | null) {
  if (!enabled() || !time || !sign || !/^\d{9,11}$/.test(time) || Math.abs(Date.now() / 1000 - Number(time)) > 300) return false;
  const h = crypto.createHash("sha256").update(body).digest("hex");
  return same(hmac(`${time}\n${method.toUpperCase()}\n${pathWithQuery}\n${h}`), String(sign).toLowerCase());
}
const used = new Map<string, number>();
export function oneTimeToken(p: { kind: "support" | "platform"; tid?: number }) {
  const body = Buffer.from(JSON.stringify({ ...p, exp: Math.floor(Date.now() / 1000) + 60, n: crypto.randomBytes(9).toString("base64url") })).toString("base64url");
  return body + "." + hmac("enter." + body);
}
export function readOneTime(t: string): { kind: "support" | "platform"; tid?: number } | null {
  const [body, sig] = String(t || "").split("."); if (!enabled() || !body || !sig || !same(hmac("enter." + body), sig)) return null;
  let p: D; try { p = JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return null; }
  const now = Date.now() / 1000; if (!(p.exp > now) || used.has(p.n)) return null;
  for (const [k, e] of used) if (e < now) used.delete(k);
  used.set(p.n, p.exp); return { kind: p.kind === "platform" ? "platform" : "support", tid: p.tid ? Number(p.tid) : undefined };
}
/** The platform admin the console acts as: the oldest active one. */
export async function consoleAdmin() {
  const [a] = await asSystem(() => db.select().from(schema.platformAdmins).where(eq(schema.platformAdmins.active, true)).orderBy(asc(schema.platformAdmins.createdAt)).limit(1));
  if (!a) throw new HttpError(409, "Zentra has no active platform admin yet.");
  return a;
}

// ------------------------------------------------------------------ licences
type Row = Awaited<ReturnType<typeof listLicences>>[number];
const money = (v: unknown) => (v === null || v === undefined || v === "" ? undefined : Number(v));
function shape(r: Row, t: typeof T.$inferSelect, payments: D[]) {
  const prices: D = {};
  for (const [k, v] of [["monthly", t.priceMonthly], ["quarterly", t.priceQuarterly], ["yearly", t.priceYearly], ["five_year", t.priceFiveYear]] as const) { const n = money(v); if (n && n > 0) prices[k] = n; }
  const status = t.status === "suspended" ? "suspended" : isPaused(t) ? "paused" : r.status === "expired" ? "expired" : "active";
  return {
    id: String(t.id), name: t.name, owner: r.owner ? { name: r.owner.name, email: r.owner.email } : null, plan: t.plan, status, demo: /demo/i.test(t.plan),
    seats: t.maxUsers, used: r.users, lastLoginAt: r.lastLogin?.at ?? null, startsOn: t.createdAt.toISOString().slice(0, 10), endsOn: t.validUntil, createdAt: t.createdAt.toISOString(),
    currency: t.billingCurrency, prices,
    payments: payments.slice(0, 20).map((p) => ({ id: p.id, at: (p.paidAt ?? p.createdAt)?.toISOString?.() ?? null, amount: Number(p.amount), currency: p.currency, method: p.method, reference: p.reference || "", periodTo: p.periodTo || null, status: p.status })),
    extra: { licenceKey: t.licenceKey, country: t.country, leads: r.leads, leads30: r.leads30, members: r.members, pausedFrom: t.pausedFrom, pausedUntil: t.pausedUntil, billingFrequency: t.billingFrequency },
  };
}
export async function list() {
  return asSystem(async () => {
    const rows = await listLicences(); const tenants = await db.select().from(T);
    const pays = await db.select().from(schema.licencePayments);
    return rows.map((r) => {
      const t = tenants.find((x) => x.id === r.id)!;
      const p = pays.filter((x) => x.licenceId === r.id).sort((a, b) => +b.createdAt - +a.createdAt);
      return shape(r, t, p);
    });
  });
}
export async function one(idRaw: string) {
  const id = Number(idRaw); if (!Number.isInteger(id)) throw new HttpError(404, "Licence not found");
  return asSystem(async () => {
    const g = await getLicence(id); if (!g || !g.row) throw new HttpError(404, "Licence not found");
    return shape(g.row, g.tenant, g.payments as D[]);
  });
}
export async function create(b: D) {
  const startsOn = DAY.test(s(b.startsOn, 10)) ? s(b.startsOn, 10) : todayISO();
  void startsOn; // Zentra counts a licence from the day it is created
  const { tenant, password } = await createLicence({
    name: s(b.name, 120), country: s(b.country, 60) || "India", plan: s(b.plan, 40) || "Starter", maxUsers: Math.floor(Number(b.seats)), validUntil: s(b.endsOn, 10), notes: s(b.notes, 500) || null,
    ownerName: s(b.ownerName, 120), ownerEmail: s(b.ownerEmail, 191), ownerPassword: s(b.ownerPassword, 100) || null,
  });
  await audit(ACTOR, "Created licence", tenant.id, `${tenant.name} · ${tenant.plan} · ${tenant.maxUsers} users · until ${tenant.validUntil}`);
  return { licence: await one(String(tenant.id)), login: { username: s(b.ownerEmail, 191).toLowerCase(), password: password ?? "(uses their existing Zentra password)" } };
}
export async function update(idRaw: string, b: D) {
  const id = Number(idRaw);
  await asSystem(async () => {
    const [t] = Number.isInteger(id) ? await db.select().from(T).where(eq(T.id, id)) : []; if (!t) throw new HttpError(404, "Licence not found");
    const next = {
      name: b.name === undefined ? t.name : s(b.name, 120), plan: b.plan === undefined ? t.plan : s(b.plan, 40) || t.plan,
      maxUsers: b.seats === undefined ? t.maxUsers : Math.floor(Number(b.seats)), validUntil: b.endsOn === undefined ? t.validUntil : s(b.endsOn, 10),
      status: b.status === "suspended" ? "suspended" : b.status === "active" ? "active" : t.status, notes: b.notes === undefined ? t.notes : s(b.notes, 500) || null,
      country: t.country,
    };
    if (b.status !== undefined && b.status !== "active" && b.status !== "suspended") throw new HttpError(400, "Status is active or suspended.");
    validateLicence(next, false);
    const prices: D = {};
    if (b.prices && typeof b.prices === "object") {
      const m = (v: unknown) => { const n = Number(v); return v === undefined ? undefined : n > 0 ? n.toFixed(2) : null; };
      for (const [k, col] of [["monthly", "priceMonthly"], ["quarterly", "priceQuarterly"], ["yearly", "priceYearly"], ["five_year", "priceFiveYear"]] as const) { const v = m(b.prices[k]); if (v !== undefined) prices[col] = v; }
      if (b.currency) prices.billingCurrency = s(b.currency, 3).toUpperCase();
    }
    const { country: _c, ...rest } = next; void _c;
    // Changing the plan, users or end date accepts a company that signed up by itself (see lib/identity emailVouched).
    const accepts = next.plan !== t.plan || next.maxUsers !== t.maxUsers || next.validUntil !== t.validUntil;
    await db.update(T).set({ ...rest, ...prices, ...(accepts ? { selfSignup: false } : {}) }).where(eq(T.id, t.id));
    if (next.name !== t.name) await withTenant(t.id, () => db.update(schema.settings).set({ companyName: next.name }).where(eq(schema.settings.tenantId, t.id)));
    const changes = (["name", "plan", "maxUsers", "validUntil", "status", "notes"] as const).filter((k) => String(next[k] ?? "") !== String(t[k] ?? ""));
    if (changes.length) await audit(ACTOR, next.status !== t.status ? (next.status === "suspended" ? "Suspended licence" : "Re-activated licence") : "Updated licence", t.id, changes.map((k) => `${k}: ${t[k] ?? "—"} → ${next[k] ?? "—"}`).join("; "));
  });
  return one(idRaw);
}
export async function pay(idRaw: string, b: D) {
  const id = Number(idRaw), amount = Number(b.amount), endsOn = s(b.endsOn, 10);
  if (!(amount >= 0)) throw new HttpError(400, "Enter the amount."); if (!DAY.test(endsOn)) throw new HttpError(400, "Pick the new end date.");
  await asSystem(async () => {
    const [t] = Number.isInteger(id) ? await db.select().from(T).where(eq(T.id, id)) : []; if (!t) throw new HttpError(404, "Licence not found");
    const ref = s(b.reference, 200);
    if (ref) { // the same payment sent twice is saved once
      const dup = (await db.select().from(schema.licencePayments).where(eq(schema.licencePayments.licenceId, t.id))).some((p) => p.reference === ref && p.status === "paid" && p.periodTo === endsOn);
      if (dup) return;
    }
    // A period the console names (monthly…) would move the date by itself; the console has already worked out the date, so it is always "custom until".
    const method = s(b.method, 40).toLowerCase();
    await recordManualPayment(t, {
      frequency: "custom", customUntil: endsOn, amount, method: ["bank", "cash", "upi", "other", "razorpay", "cashfree"].includes(method) ? method : "other",
      reference: ref || undefined, note: s(b.note, 400) || `Through Holistic Console${isFrequency(b.period) ? ` (${b.period})` : ""}`,
      paidOn: DAY.test(s(b.paidOn, 10)) ? s(b.paidOn, 10) : undefined, by: ACTOR,
    });
    await audit(ACTOR, "Recorded a payment", t.id, `${amount.toFixed(2)} ${t.billingCurrency}, now valid until ${endsOn}`);
  });
  return one(idRaw);
}
// ------------------------------------------------------------------ the people who sign in to one company
async function signIns(idRaw: string) {
  const id = Number(idRaw), M = schema.teamMembers;
  return asSystem(async () => {
    const [t] = Number.isInteger(id) ? await db.select().from(T).where(eq(T.id, id)) : []; if (!t) throw new HttpError(404, "Licence not found");
    const rows = await db.select().from(M).where(eq(M.tenantId, t.id)).orderBy(asc(M.createdAt));
    return { t, rows: rows.filter((m) => m.canLogin && m.userId) };
  });
}
export async function people(idRaw: string) {
  const { rows } = await signIns(idRaw);
  const owner = rows.find((m) => m.role === "owner" && m.active) ?? rows.find((m) => m.role === "owner");
  return rows.map((m) => ({ id: m.id, name: m.name, login: m.email ?? "", role: m.role[0].toUpperCase() + m.role.slice(1), active: m.active, owner: m === owner, lastLoginAt: m.lastLoginAt?.toISOString() ?? null }));
}
async function person(idRaw: string, mid: string) {
  const { t, rows } = await signIns(idRaw), m = rows.find((x) => x.id === mid); if (!m) throw new HttpError(404, "User not found.");
  return { t, m, userId: m.userId! };
}
async function matches(userId: string, password: string) {
  return asSystem(async () => { const [u] = await db.select({ h: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, userId)); return verifyPassword(password, u?.h); });
}
export async function checkPassword(idRaw: string, mid: string, password: unknown) {
  return matches((await person(idRaw, mid)).userId, String(password ?? ""));
}
/** Zentra keeps an encrypted copy of each sign-in's password, so it can be shown. */
export async function showPassword(idRaw: string, mid: string) {
  const { userId } = await person(idRaw, mid), password = await revealUserPassword(userId);
  if (!password) return { status: "unknown" };
  return (await matches(userId, password)) ? { status: "ok", password } : { status: "changed" };
}
export async function resetPassword(idRaw: string, mid: string) {
  const { t, m, userId } = await person(idRaw, mid), password = await resetUserPassword(userId);
  await audit(ACTOR, "Reset a password", t.id, m.email ?? m.name);
  return { username: m.email ?? "", password };
}
export async function setPassword(idRaw: string, mid: string, chosen: unknown) {
  const { t, m, userId } = await person(idRaw, mid), password = String(chosen ?? "");
  if (password.length < 8 || password.length > 72) throw new HttpError(400, "Use 8 to 72 characters.");
  await resetUserPassword(userId, password);
  await audit(ACTOR, "Set a password", t.id, m.email ?? m.name);
  return { username: m.email ?? "" };
}
/** People sign in with their email: it changes on the sign-in and on every company it belongs to. */
export async function setUsername(idRaw: string, mid: string, wanted: unknown) {
  const { t, m, userId } = await person(idRaw, mid), email = s(wanted, 191).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Zentra signs people in by email. Enter an email address.");
  const taken = await userByEmail(email);
  if (taken && taken.id !== userId) throw new HttpError(409, "That email already has a sign-in in Zentra.");
  await asSystem(async () => {
    await db.update(schema.users).set({ email, sessionVersion: sql`${schema.users.sessionVersion} + 1` }).where(eq(schema.users.id, userId));
    await db.update(schema.teamMembers).set({ email }).where(eq(schema.teamMembers.userId, userId));
  });
  await audit(ACTOR, "Changed a sign-in email", t.id, `${m.email ?? m.name} to ${email}`);
  return { username: email };
}
/** Deletes the company and ALL its data. */
export async function remove(idRaw: string, confirm: unknown) {
  const id = Number(idRaw), norm = (v: unknown) => s(v, 200).replace(/\s+/g, " ").toLowerCase();
  await asSystem(async () => {
    const [t] = Number.isInteger(id) ? await db.select().from(T).where(eq(T.id, id)) : []; if (!t) throw new HttpError(404, "Licence not found");
    if (norm(confirm) !== norm(t.name)) throw new HttpError(400, "Type the company name exactly to delete it.");
    await db.delete(T).where(eq(T.id, t.id));
    await audit(ACTOR, "Deleted licence and all its data", null, `${t.name} (${t.licenceKey})`);
  });
}
export async function openUrl(origin: string, idRaw: string | null) {
  if (idRaw === null) return origin + "/api/console/v1/enter?t=" + oneTimeToken({ kind: "platform" });
  const id = Number(idRaw);
  const [t] = Number.isInteger(id) ? await asSystem(() => db.select().from(T).where(eq(T.id, id))) : []; if (!t) throw new HttpError(404, "Licence not found");
  return origin + "/api/console/v1/enter?t=" + oneTimeToken({ kind: "support", tid: t.id });
}
