/**
 * Applies src/db/migrations/*.sql in order (each once, in a transaction), then gives the app's
 * restricted database role access to company tables only.
 *
 *   DATABASE_URL      owner role — runs migrations, platform console, sign-in lookups
 *   APP_DATABASE_URL  restricted role — every company request; row-level security applies to it
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

// Company tables are every zentra_ table with a tenant_id column (the audit log is platform-only).
const PLATFORM_TABLES = ["tenants", "platform_admins", "audit_log", "migrations", "users", "licence_payments"];

async function main() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("SELECT pg_advisory_lock(727274)");
    await db.query("CREATE TABLE IF NOT EXISTS zentra_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const done = new Set((await db.query("SELECT name FROM zentra_migrations")).rows.map((r) => r.name));
    const dir = path.join(process.cwd(), "src/db/migrations");
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(file)) continue;
      process.stdout.write(`  applying ${file} … `);
      await db.query("BEGIN");
      try {
        await db.query(fs.readFileSync(path.join(dir, file), "utf8"));
        await db.query("INSERT INTO zentra_migrations (name) VALUES ($1)", [file]);
        await db.query("COMMIT");
        console.log("done");
      } catch (e) {
        await db.query("ROLLBACK");
        console.log("failed");
        throw e;
      }
    }

    const appUrl = process.env.APP_DATABASE_URL;
    if (!appUrl) throw new Error("APP_DATABASE_URL is not set — the app needs its own restricted database login.");
    const appRole = decodeURIComponent(new URL(appUrl).username);
    const owner = (await db.query("SELECT current_user AS u")).rows[0].u;
    if (appRole === owner) throw new Error("APP_DATABASE_URL must use a different database login from DATABASE_URL.");
    const r = await db.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1", [appRole]);
    if (!r.rowCount) throw new Error(`Database role "${appRole}" doesn't exist.`);
    if (r.rows[0].rolsuper || r.rows[0].rolbypassrls) throw new Error(`Database role "${appRole}" can bypass row-level security; it must be a plain login.`);
    const role = `"${appRole.replace(/"/g, '""')}"`;
    const COMPANY_TABLES: string[] = (await db.query(
      `SELECT DISTINCT c.table_name AS t FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id' AND c.table_name LIKE 'zentra\\_%' AND c.table_name <> 'zentra_audit_log'`,
    )).rows.map((r) => String(r.t).replace(/^zentra_/, ""));
    for (const t of COMPANY_TABLES) await db.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON zentra_${t} TO ${role}`);
    for (const t of PLATFORM_TABLES) await db.query(`REVOKE ALL ON zentra_${t} FROM ${role}`);
    await db.query(`REVOKE ALL ON SEQUENCE zentra_tenants_id_seq, zentra_audit_log_id_seq FROM ${role}`);

    // Refuse to run if any company table lost its protection.
    const unprotected = await db.query(
      `SELECT c.relname FROM pg_class c WHERE c.relname = ANY($1) AND (NOT c.relrowsecurity OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid))`,
      [COMPANY_TABLES.map((t) => `zentra_${t}`)],
    );
    if (unprotected.rowCount) throw new Error(`Row-level security missing on: ${unprotected.rows.map((x) => x.relname).join(", ")}`);
    console.log("  database is up to date; company isolation checked");
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
