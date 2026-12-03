import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { asSystem, db, schema, withTenant } from "@/db";
import { DAY, PLATFORM_COOKIE, USER_COOKIE, readToken, signToken, type PlatformToken, type UserToken } from "./session";
import { licenceState } from "./licence";
import { HttpError } from "./errors";
import { FULL, hasConfig, level, type Perms } from "./permissions";
import type { TenantUser } from "@/db";

export type Role = "owner" | "admin" | "member";
export type Company = { id: number; name: string; role: string; blocked: boolean };
export type Me = {
  id: string | null;            // team member id in the current company (null for platform support)
  userId: string | null;        // the sign-in (same across companies)
  companies: Company[];         // every company this sign-in can open
  name: string;
  email: string | null;
  role: Role;                   // "owner" has everything; others get their role's permissions
  roleName: string;
  perms: Perms;
  departmentId: string | null;
  support: { adminId: string; adminName: string } | null;
  tenant: { id: number; name: string; validUntil: string; status: string; pausedFrom: string | null; pausedUntil: string | null; maxUsers: number; publicId: string; webhookToken: string; plan: string; country: string };
};
export type PlatformMe = { id: string; name: string; email: string };

export { HttpError };

/** Can open Config (at least one Config page). */
export const isAdmin = (me: Me) => me.role === "owner" || hasConfig(me.perms);
export const can = (me: Me, module: string, min = 1) => me.role === "owner" || level(me.perms, module) >= min;
const userOf = (me: Me): TenantUser => ({ id: me.id, name: me.name, perms: me.perms, isOwner: me.role === "owner" || !!me.support, departmentId: me.departmentId });
const infoOf = (me: Me) => ({ publicId: me.tenant.publicId, name: me.tenant.name, user: userOf(me) });

// ------------------------------------------------------------------ cookies
async function secureCookie() {
  const h = await headers();
  return h.get("x-forwarded-proto") === "https" || (process.env.APP_URL ?? "").startsWith("https://");
}
export async function setUserCookie(res: NextResponse, tok: Omit<UserToken, "t" | "exp">, ttl = 30 * DAY) {
  res.cookies.set(USER_COOKIE, await signToken({ t: "u", ...tok, exp: Math.floor(Date.now() / 1000) + ttl }), {
    httpOnly: true, sameSite: "lax", secure: await secureCookie(), path: "/", maxAge: ttl,
  });
}
export async function setPlatformCookie(res: NextResponse, tok: Omit<PlatformToken, "t" | "exp">) {
  const ttl = 12 * 3600;
  res.cookies.set(PLATFORM_COOKIE, await signToken({ t: "p", ...tok, exp: Math.floor(Date.now() / 1000) + ttl }), {
    httpOnly: true, sameSite: "strict", secure: await secureCookie(), path: "/", maxAge: ttl,
  });
}

// ------------------------------------------------------------------ the phone app
// The Zentra app for iOS and Android signs in with the same signed session, sent as "Authorization: Bearer <token>"
// instead of a cookie. Everything else (company, role, licence, signed-out-everywhere) is checked the same way.
export const APP_TTL = 90 * DAY;
async function appToken() {
  const h = (await headers()).get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : undefined;
}
/** A session token for the app (same contents as the cookie), returned to it in JSON. */
export const appSession = (tok: Omit<UserToken, "t" | "exp">) => signToken({ t: "u", ...tok, exp: Math.floor(Date.now() / 1000) + APP_TTL });
export const isApp = (req: NextRequest) => req.headers.get("x-zentra-app") === "1";

// ------------------------------------------------------------------ who is signed in
/** Company user from the session cookie, checked against the database on every request. */
export async function getMe(): Promise<Me | null> {
  const tok = await readToken<UserToken>((await cookies()).get(USER_COOKIE)?.value ?? (await appToken()), "u");
  if (!tok) return null;
  return asSystem(async () => {
    const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tok.tid));
    if (!t) return null;
    const tenant = { id: t.id, name: t.name, validUntil: t.validUntil, status: t.status, pausedFrom: t.pausedFrom, pausedUntil: t.pausedUntil, maxUsers: t.maxUsers, publicId: t.publicId, webhookToken: t.webhookToken, plan: t.plan, country: t.country };

    if (tok.imp) {
      const [a] = await db.select().from(schema.platformAdmins).where(eq(schema.platformAdmins.id, tok.imp));
      if (!a?.active || a.sessionVersion !== tok.v) return null;
      return { id: null, userId: null, companies: [{ id: t.id, name: t.name, role: "Support", blocked: false }], name: `Support (${a.name})`, email: null, role: "admin", roleName: "Platform support", perms: FULL, departmentId: null, support: { adminId: a.id, adminName: a.name }, tenant } satisfies Me;
    }

    if (licenceState(t).blocked || !tok.uid) return null;
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, tok.uid));
    if (!u || u.sessionVersion !== tok.v) return null;
    const [m] = await db.select().from(schema.teamMembers)
      .where(and(eq(schema.teamMembers.userId, u.id), eq(schema.teamMembers.tenantId, t.id), eq(schema.teamMembers.canLogin, true)));
    if (!m) return null;
    const isOwner = m.role === "owner";
    const [r] = m.roleId ? await db.select().from(schema.roles).where(and(eq(schema.roles.id, m.roleId), eq(schema.roles.tenantId, t.id))) : [];
    return {
      id: m.id, userId: u.id, companies: await companiesOf(u.id), name: m.name, email: u.email, role: m.role as Role,
      roleName: isOwner ? "Owner" : r?.name ?? "No role", perms: isOwner ? FULL : (r?.permissions ?? {}),
      departmentId: m.departmentId, support: null, tenant,
    } satisfies Me;
  });
}

/** Companies a sign-in belongs to (runs in platform context). */
export async function companiesOf(userId: string): Promise<Company[]> {
  const M = schema.teamMembers, T = schema.tenants, R = schema.roles;
  const rows = await db.select({ id: T.id, name: T.name, status: T.status, validUntil: T.validUntil, pausedFrom: T.pausedFrom, pausedUntil: T.pausedUntil, role: M.role, roleName: R.name })
    .from(M).innerJoin(T, eq(T.id, M.tenantId)).leftJoin(R, eq(R.id, M.roleId))
    .where(and(eq(M.userId, userId), eq(M.canLogin, true))).orderBy(T.name);
  return rows.map((r) => ({ id: r.id, name: r.name, role: r.role === "owner" ? "Owner" : r.roleName ?? "Member", blocked: licenceState(r).blocked }));
}

export async function getPlatformAdmin(): Promise<PlatformMe | null> {
  const tok = await readToken<PlatformToken>((await cookies()).get(PLATFORM_COOKIE)?.value, "p");
  if (!tok) return null;
  return asSystem(async () => {
    const [a] = await db.select().from(schema.platformAdmins).where(eq(schema.platformAdmins.id, tok.aid));
    if (!a?.active || a.sessionVersion !== tok.v) return null;
    return { id: a.id, name: a.name, email: a.email };
  });
}

// ------------------------------------------------------------------ wrappers
/** Server page for a company. Data must be loaded inside `fn` (that's where the company is set). */
type Gate = { admin?: boolean; perm?: [module: string, min?: number] };
const allowed = (me: Me, g: Gate) => (!g.admin || isAdmin(me)) && (!g.perm || can(me, g.perm[0], g.perm[1] ?? 1));

/**
 * Every company API path belongs to a permission; a route can ask for more but never less.
 * [path prefix, permission key, minimum level] — the first match wins.
 */
const API_MODULES: [string, string, number][] = [
  ["/api/contacts/import", "cfg_leadimport", 2], ["/api/contacts", "leads", 1], ["/api/pipeline", "leads", 1], ["/api/sync", "leads", 1],
  ["/api/tasks", "tasks", 1], ["/api/todos", "todo", 1], ["/api/planner/share", "planner", 1], ["/api/planner", "planner", 1], ["/api/reports", "reports", 1], ["/api/backups", "cfg_backups", 2], ["/api/projects", "tasks", 1], ["/api/events", "calendar", 1], ["/api/messages", "messages", 1],
  ["/api/calls", "calls", 1], ["/api/revenue", "forecasts", 1], ["/api/forecasts", "forecasts", 1], ["/api/campaigns", "campaigns", 1],
  ["/api/documents", "documents", 1], ["/api/drive/files", "documents", 1], ["/api/drive", "cfg_integrations", 2], ["/api/mail", "email", 1],
  ["/api/team/dashboard", "team", 1], ["/api/data", "data", 1],
  ["/api/config/roles", "cfg_roles", 2], ["/api/config/api-keys", "cfg_api", 2], ["/api/templates", "cfg_emails", 2],
  ["/api/email/test", "cfg_emails", 2], ["/api/webhooks/test", "cfg_integrations", 2],
];
export const moduleForPath = (path: string) => API_MODULES.find(([p]) => path === p || path.startsWith(p + "/"));

export async function tenantPage<T>(fn: (me: Me) => Promise<T>, opts: Gate = {}): Promise<T> {
  const me = await getMe();
  if (!me) redirect("/login");
  if (!allowed(me, opts)) redirect("/home");
  return withTenant(me.tenant.id, () => fn(me), infoOf(me));
}

type Handler<C> = (req: NextRequest, me: Me, ctx: C) => Promise<Response>;
/** API route for a company. Every database call inside runs as that company. */
export function tenantApi<C = unknown>(handler: Handler<C>, opts: Gate = {}) {
  return async (req: NextRequest, ctx: C) => {
    const me = await getMe();
    if (!me) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    const mod = moduleForPath(req.nextUrl.pathname);
    if (mod && !can(me, mod[1], mod[2])) return NextResponse.json({ error: "Your role doesn't include this. Ask your admin." }, { status: 403 });
    if (!allowed(me, opts)) return NextResponse.json({ error: opts.admin ? "Only workspace admins can do that." : "Your role doesn't include this. Ask your admin." }, { status: 403 });
    try {
      return await withTenant(me.tenant.id, () => handler(req, me, ctx), infoOf(me));
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/**
 * For routes that reach past the current company (things shared with this sign-in from other companies):
 * signed in, but no company opened. Use inCompany() for the current company's own data.
 */
export function userApi<C = unknown>(handler: Handler<C>) {
  return async (req: NextRequest, ctx: C) => {
    const me = await getMe();
    if (!me) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    try { return await handler(req, me, ctx); } catch (e) { return errorResponse(e); }
  };
}
export const inCompany = <T>(me: Me, fn: () => Promise<T>) => withTenant(me.tenant.id, fn, infoOf(me));

export async function platformPage<T>(fn: (admin: PlatformMe) => Promise<T>): Promise<T> {
  const admin = await getPlatformAdmin();
  if (!admin) redirect("/platform/login");
  return asSystem(() => fn(admin));
}

type PHandler<C> = (req: NextRequest, admin: PlatformMe, ctx: C) => Promise<Response>;
export function platformApi<C = unknown>(handler: PHandler<C>) {
  return async (req: NextRequest, ctx: C) => {
    const admin = await getPlatformAdmin();
    if (!admin) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    try {
      return await asSystem(() => handler(req, admin, ctx));
    } catch (e) {
      return errorResponse(e);
    }
  };
}

function errorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(e);
  const msg = e instanceof Error ? e.message : "Something went wrong";
  return NextResponse.json({ error: /not found/i.test(msg) ? msg : "Something went wrong. Try again." }, { status: /not found/i.test(msg) ? 404 : 500 });
}

// ------------------------------------------------------------------ audit + sign-in throttling
export async function audit(actor: string, action: string, tenantId: number | null, detail?: string) {
  await asSystem(() => db.insert(schema.auditLog).values({ actor, action, tenantId, detail: detail ?? null }));
}

const attempts = new Map<string, { n: number; until: number }>();
/** Max 8 failed sign-ins per email+IP per 15 minutes. */
export function throttle(key: string) {
  const now = Date.now();
  const a = attempts.get(key);
  if (a && a.until > now && a.n >= 8) return Math.ceil((a.until - now) / 60000);
  return 0;
}
export function recordFailure(key: string) {
  const now = Date.now();
  const a = attempts.get(key);
  attempts.set(key, a && a.until > now ? { n: a.n + 1, until: a.until } : { n: 1, until: now + 15 * 60000 });
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
}
export const clearFailures = (key: string) => attempts.delete(key);
export function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

export const lower = (col: unknown) => sql`lower(${col})`;
