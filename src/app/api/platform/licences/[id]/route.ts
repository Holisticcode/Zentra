import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema, withTenant } from "@/db";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { validateLicence } from "@/lib/provision";
import { todayISO } from "@/lib/licence";
import { isFrequency } from "@/lib/billing";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Ctx = { params: Promise<{ id: string }> };
const T = schema.tenants;

async function load(params: Ctx["params"]) {
  const id = Number((await params).id);
  const [t] = Number.isInteger(id) ? await db.select().from(T).where(eq(T.id, id)) : [];
  if (!t) throw new HttpError(404, "Licence not found");
  return t;
}

export const PATCH = platformApi<Ctx>(async (req, admin, { params }) => {
  const t = await load(params);
  const b = await req.json();

  // Pause from a date (today or later), optionally resuming on a later date.
  // How this company pays: frequency, currency, a price for each frequency, and bank details for transfers.
if (b.billing) {
const x = b.billing;
if (!isFrequency(x.frequency)) throw new HttpError(400, "Pick a billing frequency.");
const money = (v: unknown) => {
if (v === "" || v === null || v === undefined) return null;
const n = Number(v);
if (!(n >= 0)) throw new HttpError(400, "Prices must be numbers.");
return n.toFixed(2);
};
const currency = String(x.currency || "INR").trim().toUpperCase().slice(0, 3);
await db.update(T).set({
billingFrequency: x.frequency, billingCurrency: currency,
priceMonthly: money(x.priceMonthly), priceQuarterly: money(x.priceQuarterly), priceYearly: money(x.priceYearly), priceFiveYear: money(x.priceFiveYear),
bankDetails: String(x.bankDetails ?? "").trim() || null,
oneTimeCost: money(x.oneTimeCost), oneTimeLabel: String(x.oneTimeLabel ?? "").trim().slice(0, 80) || null,
// A changed amount is a new charge, so it is unpaid again.
...(money(x.oneTimeCost) !== (t.oneTimeCost === null ? null : Number(t.oneTimeCost).toFixed(2)) ? { oneTimePaid: false } : {}),
}).where(eq(T.id, t.id));
await audit(admin.name, "Updated billing", t.id, x.frequency + " in " + currency);
return NextResponse.json({ ok: true });
}

if (b.pause) {
    const from = String(b.pause.from ?? ""), until = b.pause.until ? String(b.pause.until) : null;
    const reason = String(b.pause.reason ?? "").trim() || null;
    if (!DAY.test(from)) throw new HttpError(400, "Pick the date the pause starts.");
    if (from < todayISO()) throw new HttpError(400, "The pause can start today or later.");
    if (until && (!DAY.test(until) || until <= from)) throw new HttpError(400, "The resume date must be after the pause starts.");
    await db.update(T).set({ pausedFrom: from, pausedUntil: until, pauseReason: reason, status: "active" }).where(eq(T.id, t.id));
    await audit(admin.name, from === todayISO() ? "Paused licence" : "Scheduled a pause", t.id,
      `from ${from}${until ? `, resumes ${until}` : " until resumed"}${reason ? ` · ${reason}` : ""}`);
    return NextResponse.json({ ok: true });
  }
  if (b.resume) {
    await db.update(T).set({ pausedFrom: null, pausedUntil: null, pauseReason: null, status: "active" }).where(eq(T.id, t.id));
    await audit(admin.name, t.pausedFrom && t.pausedFrom > todayISO() ? "Cancelled scheduled pause" : "Resumed licence", t.id);
    return NextResponse.json({ ok: true });
  }

  const next = {
    name: String(b.name ?? t.name).trim(), country: String(b.country ?? t.country), plan: String(b.plan ?? t.plan),
    maxUsers: b.maxUsers === undefined ? t.maxUsers : Number(b.maxUsers), validUntil: String(b.validUntil ?? t.validUntil),
    status: b.status === "suspended" ? "suspended" : b.status === "active" ? "active" : t.status,
    notes: b.notes === undefined ? t.notes : String(b.notes).trim() || null,
  };
  validateLicence(next, false);
  await db.update(T).set(next).where(eq(T.id, t.id));
  // The name shown inside the app (sidebar, emails) lives in the company's settings; keep both the same.
  if (next.name !== t.name) await withTenant(t.id, () => db.update(schema.settings).set({ companyName: next.name }).where(eq(schema.settings.tenantId, t.id)));
  const changes = (Object.keys(next) as (keyof typeof next)[]).filter((k) => String(next[k] ?? "") !== String(t[k] ?? ""));
  if (changes.length) {
    const label = next.status !== t.status ? (next.status === "suspended" ? "Suspended licence" : "Re-activated licence") : "Updated licence";
    await audit(admin.name, label, t.id, changes.map((k) => `${k}: ${t[k] ?? "—"} → ${next[k] ?? "—"}`).join("; "));
  }
  return NextResponse.json({ ok: true });
});

/** Deletes the company and ALL its data. Requires the exact company name. */
export const DELETE = platformApi<Ctx>(async (req, admin, { params }) => {
  const t = await load(params);
  const { confirm } = await req.json().catch(() => ({}));
  if (confirm !== t.name) throw new HttpError(400, "Type the company name exactly to delete it.");
  await db.delete(T).where(eq(T.id, t.id));
  await audit(admin.name, "Deleted licence and all its data", null, `${t.name} (${t.licenceKey})`);
  return NextResponse.json({ ok: true });
});
