import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";
import * as schema from "./schema";

/**
 * Company isolation, enforced in two layers:
 *
 * 1. Every company request runs inside `withTenant(id, …)`: one transaction on the app's
 *    RESTRICTED database login with `app.tenant_id` set. PostgreSQL row-level security then only
 *    lets it see and write that company's rows — even a query with no WHERE clause.
 * 2. `db` has no connection of its own. Used outside withTenant/asSystem it throws instead of
 *    running, so a forgotten wrapper can never fall back to an unrestricted connection.
 *
 * `asSystem` uses the database OWNER login (no row filtering) and is only for the platform
 * console, sign-in lookups and resolving which company a webhook belongs to.
 */

// Business time zone drives "today", "this week" and follow-ups due.
const APP_TZ = process.env.APP_TIMEZONE || "Australia/Melbourne";
process.env.TZ = APP_TZ;

/** The person a company request runs as (absent for webhooks and background jobs). */
export type TenantUser = { id: string | null; name: string; perms: Record<string, number>; isOwner: boolean; departmentId: string | null };
export type TenantInfo = { publicId: string; name: string; user?: TenantUser };
type Ctx = { kind: "tenant"; tenantId: number; info?: TenantInfo; client: PoolClient } | { kind: "system"; client: Pool };
const g = globalThis as unknown as { zentraPools?: { owner: Pool; app: Pool }; zentraCtx?: AsyncLocalStorage<Ctx> };

function makePools() {
  const appUrl = process.env.APP_DATABASE_URL;
  if (!appUrl) throw new Error("APP_DATABASE_URL is not set. Zentra needs a restricted database login for company data.");
  const opts = { options: `-c timezone=${APP_TZ}` };
  return {
    owner: new Pool({ connectionString: process.env.DATABASE_URL, max: 5, ...opts }),
    app: new Pool({ connectionString: appUrl, max: 15, ...opts }),
  };
}
function pools() {
  return (g.zentraPools ??= makePools());
}
const als = (g.zentraCtx ??= new AsyncLocalStorage<Ctx>());

/** Forwards each query to the connection of the current context, or refuses. */
const router = {
  query(...args: unknown[]) {
    const ctx = als.getStore();
    if (!ctx) throw new Error("Database used outside a company or platform context.");
    return (ctx.client.query as (...a: unknown[]) => unknown)(...args);
  },
};
export const db = drizzle(router as unknown as Pool, { schema });
export { schema };

export function currentTenantId(): number {
  const ctx = als.getStore();
  if (ctx?.kind !== "tenant") throw new Error("No company in this context.");
  return ctx.tenantId;
}

export function currentTenantInfo(): TenantInfo | undefined {
  const ctx = als.getStore();
  return ctx?.kind === "tenant" ? ctx.info : undefined;
}

/** Runs `fn` as company `tenantId`, in one transaction (committed if fn succeeds). */
export async function withTenant<T>(tenantId: number, fn: () => Promise<T>, info?: TenantInfo): Promise<T> {
  if (!Number.isInteger(tenantId) || tenantId <= 0) throw new Error("Invalid company.");
  const cur = als.getStore();
  if (cur?.kind === "tenant") {
    if (cur.tenantId === tenantId) return await fn();
    throw new Error("Refusing to switch company inside another company's request.");
  }
  const client = await pools().app.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [String(tenantId)]);
    // "Own records only" permissions are enforced by restrictive row-level policies (migration 0004).
    const u = info?.user;
    if (u) {
      const scope = (k: string) => (u.isOwner || (u.perms[k] ?? 0) >= 2 ? "all" : "own");
      await client.query(
        "SELECT set_config('app.member_id', $1, true), set_config('app.lead_scope', $2, true), set_config('app.call_scope', $3, true)",
        [u.id ?? "", scope("leads"), scope("calls")],
      );
    }
    // Await inside the context: Drizzle queries are lazy and only run when awaited.
    const result = await als.run({ kind: "tenant", tenantId, info, client }, async () => await fn());
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Platform-level access (all companies). Not for company requests. */
export async function asSystem<T>(fn: () => Promise<T>): Promise<T> {
  if (als.getStore()?.kind === "tenant") throw new Error("Platform access requested inside a company request.");
  return als.run({ kind: "system", client: pools().owner }, async () => await fn());
}

/**
 * Platform lookups from inside a company request — only for sign-in identities (zentra_users),
 * which live outside any company. Never use it to read company data.
 */
export async function asPlatform<T>(fn: () => Promise<T>): Promise<T> {
  return als.run({ kind: "system", client: pools().owner }, async () => await fn());
}

export async function closePools() {
  if (!g.zentraPools) return;
  await Promise.all([g.zentraPools.owner.end(), g.zentraPools.app.end()]);
  g.zentraPools = undefined;
}

let sp = 0;
/**
 * Runs fn so that a database error inside it doesn't abort the whole request's transaction
 * (needed wherever an error is caught and the request carries on, e.g. one bad row of an import).
 */
export async function savepoint<T>(fn: () => Promise<T>): Promise<T> {
  const ctx = als.getStore();
  if (ctx?.kind !== "tenant") return fn();
  const name = `zsp_${++sp}`;
  await ctx.client.query(`SAVEPOINT ${name}`);
  try {
    const r = await fn();
    await ctx.client.query(`RELEASE SAVEPOINT ${name}`);
    return r;
  } catch (e) {
    await ctx.client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    throw e;
  }
}
