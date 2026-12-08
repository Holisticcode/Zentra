// Platform console queries. Run inside asSystem (database owner login), so they see every company.
import fs from "node:fs";
import path from "node:path";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema, withTenant } from "@/db";
import { licenceState } from "./licence";
import { SECRET_FIELDS } from "./settings";

export type LicenceRow = Awaited<ReturnType<typeof listLicences>>[number];

export async function listLicences() {
  const res = await db.execute<{
    id: number; users: number; members: number; leads: number; leads30: number; active30: number;
    owner_id: string | null; owner_name: string | null; owner_email: string | null; owner_viewable: boolean | null; last_name: string | null; last_at: string | null;
  }>(sql`
    SELECT t.id,
      (SELECT count(*)::int FROM zentra_team_members m WHERE m.tenant_id = t.id AND m.can_login) AS users,
      (SELECT count(*)::int FROM zentra_team_members m WHERE m.tenant_id = t.id) AS members,
      (SELECT count(*)::int FROM zentra_contacts c WHERE c.tenant_id = t.id) AS leads,
      (SELECT count(*)::int FROM zentra_contacts c WHERE c.tenant_id = t.id AND c.created_at > now() - interval '30 days') AS leads30,
      (SELECT count(*)::int FROM zentra_team_members m WHERE m.tenant_id = t.id AND m.last_login_at > now() - interval '30 days') AS active30,
      o.id AS owner_id, o.name AS owner_name, o.email AS owner_email, o.viewable AS owner_viewable, l.name AS last_name, l.last_login_at AS last_at
    FROM zentra_tenants t
    LEFT JOIN LATERAL (SELECT m.id, m.name, m.email, (u.password_enc IS NOT NULL) AS viewable FROM zentra_team_members m LEFT JOIN zentra_users u ON u.id = m.user_id WHERE m.tenant_id = t.id AND m.role = 'owner' AND m.can_login ORDER BY m.created_at LIMIT 1) o ON true
    LEFT JOIN LATERAL (SELECT name, last_login_at FROM zentra_team_members m WHERE m.tenant_id = t.id AND m.last_login_at IS NOT NULL ORDER BY last_login_at DESC LIMIT 1) l ON true
  `);
  const extra = new Map(res.rows.map((r) => [r.id, r]));
// Each licence's latest paid payment and how much it has paid in total.
const paid = await db.execute<{ licence_id: number; amount: string; currency: string; frequency: string; paid_at: string; total: string }>(sql`
SELECT DISTINCT ON (p.licence_id) p.licence_id, p.amount, p.currency, p.frequency, p.paid_at,
  (SELECT coalesce(sum(x.amount), 0) FROM zentra_licence_payments x WHERE x.licence_id = p.licence_id AND x.status = 'paid') AS total
FROM zentra_licence_payments p WHERE p.status = 'paid' ORDER BY p.licence_id, p.paid_at DESC
`);
const lastPaid = new Map(paid.rows.map((r) => [r.licence_id, r]));
  const tenants = await db.select().from(schema.tenants).orderBy(schema.tenants.name);
  return tenants.map((t) => {
    const x = extra.get(t.id)!;
const lp = lastPaid.get(t.id);
    return {
      id: t.id, name: t.name, licenceKey: t.licenceKey, country: t.country, plan: t.plan, maxUsers: t.maxUsers,
      validUntil: t.validUntil, createdAt: t.createdAt.toISOString(), notes: t.notes,
      pausedFrom: t.pausedFrom, pausedUntil: t.pausedUntil, pauseReason: t.pauseReason,
      ...licenceState(t),
billing: {
frequency: t.billingFrequency, currency: t.billingCurrency, totalPaid: Number(lp?.total ?? 0),
lastPaid: lp ? { amount: Number(lp.amount), currency: lp.currency, frequency: lp.frequency, at: new Date(lp.paid_at).toISOString() } : null,
},
      users: x.users, members: x.members, leads: x.leads, leads30: x.leads30, active30: x.active30,
      owner: x.owner_email ? { id: x.owner_id!, name: x.owner_name!, email: x.owner_email, viewable: !!x.owner_viewable } : null,
      lastLogin: x.last_at ? { name: x.last_name!, at: new Date(x.last_at).toISOString() } : null,
    };
  });
}

export async function getLicence(id: number) {
  const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, id));
  if (!t) return null;
  const M = schema.teamMembers;
  const people = await db.select({ id: M.id, name: M.name, email: M.email, role: M.role, canLogin: M.canLogin, active: M.active, lastLoginAt: M.lastLoginAt, createdAt: M.createdAt, viewable: sql<boolean>`${schema.users.passwordEnc} is not null` })
    .from(M).leftJoin(schema.users, eq(schema.users.id, M.userId)).where(eq(M.tenantId, id)).orderBy(M.createdAt);
  const audit = await db.select().from(schema.auditLog).where(eq(schema.auditLog.tenantId, id)).orderBy(desc(schema.auditLog.at)).limit(25);
  const payments = await db.select().from(schema.licencePayments).where(eq(schema.licencePayments.licenceId, id)).orderBy(desc(schema.licencePayments.createdAt)).limit(100);
const [row] = (await listLicences()).filter((l) => l.id === id);
  return { tenant: t, row, people, audit, payments };
}

/** Everything one company has, as JSON. Read through that company's own restricted context. */
export async function exportCompany(t: { id: number; name: string; publicId: string }) {
  return withTenant(t.id, async () => {
    const [settings] = await db.select().from(schema.settings);
    const safeSettings: Record<string, unknown> = { ...settings };
    for (const k of SECRET_FIELDS) if (safeSettings[k]) safeSettings[k] = "(hidden)";
    const M = schema.teamMembers;
    return {
      exportedAt: new Date().toISOString(),
      company: t.name,
      settings: safeSettings,
      team: await db.select({ id: M.id, name: M.name, email: M.email, role: M.role, canLogin: M.canLogin, active: M.active, createdAt: M.createdAt }).from(M),
      contacts: await db.select().from(schema.contacts),
      notes: await db.select().from(schema.notes),
      activities: await db.select().from(schema.activities),
      emailTemplates: await db.select().from(schema.emailTemplates),
      emailLog: await db.select().from(schema.emailLogs),
      adPlatformSync: await db.select().from(schema.syncEvents),
      webhookLog: await db.select().from(schema.webhookLogs),
    };
  }, { publicId: t.publicId, name: t.name });
}

// ------------------------------------------------------------------ server backups
export const backupDir = () => process.env.BACKUP_DIR || "/opt/zentra/backups";

export function listBackups() {
  const dir = backupDir();
  try {
    return fs.readdirSync(dir)
      .filter((f) => /^[\w.-]+\.sql\.gz$/.test(f))
      .map((f) => { const st = fs.statSync(path.join(dir, f)); return { name: f, size: st.size, at: st.mtime.toISOString() }; })
      .sort((a, b) => b.at.localeCompare(a.at));
  } catch {
    return null; // folder missing (e.g. local development)
  }
}

export function pgDumpPath() {
  try {
    const versions = fs.readdirSync("/usr/lib/postgresql").sort((a, b) => Number(b) - Number(a));
    for (const v of versions) {
      const p = `/usr/lib/postgresql/${v}/bin/pg_dump`;
      if (fs.existsSync(p)) return p;
    }
  } catch {}
  return "pg_dump";
}
