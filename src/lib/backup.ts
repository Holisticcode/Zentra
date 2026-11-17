// Company backups: a .zip of one company's data (and uploaded files), downloaded on demand or sent to
// that company's own OneDrive on a schedule. Needs MS_OAUTH_CLIENT_ID / MS_OAUTH_CLIENT_SECRET on the
// server (one Microsoft app for the whole platform); each company connects its own OneDrive.
import fs from "node:fs";
import JSZip from "jszip";
import { eq, ne, sql } from "drizzle-orm";
import { asSystem, db, schema, withTenant } from "@/db";
import { HttpError } from "./errors";
import { open, seal } from "./secretbox";
import { resolveFile } from "./files";

const S = schema.settings;
export const onedriveConfigured = () => Boolean(process.env.MS_OAUTH_CLIENT_ID && process.env.MS_OAUTH_CLIENT_SECRET);
export const onedriveRedirect = () => `${(process.env.APP_URL || "").replace(/\/$/, "")}/api/backups/onedrive/callback`;
const SCOPES = "offline_access Files.ReadWrite User.Read openid email";
const MAX_FILES_BYTES = 250 * 1024 * 1024;
// Never written into a backup: secrets stay on the server.
const SECRET_COLUMN = /(pass|secret|token|_enc$|hash|refresh|webhook_key|api_key|private)/i;

export function onedriveAuthUrl(state: string) {
  const p = new URLSearchParams({ client_id: process.env.MS_OAUTH_CLIENT_ID ?? "", response_type: "code", redirect_uri: onedriveRedirect(), response_mode: "query", scope: SCOPES, state, prompt: "select_account" });
  return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${p}`;
}

async function msToken(body: Record<string, string>) {
  const res = await fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.MS_OAUTH_CLIENT_ID ?? "", client_secret: process.env.MS_OAUTH_CLIENT_SECRET ?? "", scope: SCOPES, ...body }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(400, `Microsoft: ${j.error_description?.split("\r\n")[0] ?? j.error ?? res.status}`);
  return j as { access_token: string; refresh_token?: string; id_token?: string };
}

/** OAuth callback (inside the company): store the refresh token and which account it is. */
export async function finishOnedrive(code: string, tenantId: number) {
  const t = await msToken({ grant_type: "authorization_code", code, redirect_uri: onedriveRedirect() });
  if (!t.refresh_token) throw new HttpError(400, "Microsoft didn't allow offline access. Try connecting again.");
  let account: string | null = null;
  try { const c = JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString()); account = c.email ?? c.preferred_username ?? null; } catch {}
  await db.update(S).set({ onedriveTokenEnc: seal(t.refresh_token), onedriveAccount: account }).where(eq(S.tenantId, tenantId));
}

/** Everything one company has, as a zip. Runs inside that company, so only its rows are readable. */
export async function buildBackup(tenantId: number, companyName: string, publicId: string) {
  return withTenant(tenantId, async () => {
    const zip = new JSZip();
    const tables = (await db.execute<{ t: string }>(sql`
      select distinct table_name as t from information_schema.columns
      where table_schema = 'public' and column_name = 'tenant_id' and table_name like 'zentra\\_%' and table_name not in ('zentra_audit_log')
      order by 1`)).rows.map((r) => r.t);
    const counts: Record<string, number> = {};
    for (const t of tables) {
      const rows = (await db.execute(sql.raw(`select * from "${t.replace(/"/g, "")}"`))).rows as Record<string, unknown>[];
      for (const r of rows) for (const k of Object.keys(r)) if (SECRET_COLUMN.test(k)) delete r[k];
      counts[t.replace(/^zentra_/, "")] = rows.length;
      zip.file(`data/${t.replace(/^zentra_/, "")}.json`, JSON.stringify(rows, null, 1));
    }
    // A spreadsheet-friendly copy of the leads.
    const leads = (await db.execute(sql`select c.full_name, c.phone, c.email, c.stage, c.source, c.course, c.ad_campaign, c.next_follow_up, c.created_at, m.name as owner
      from zentra_contacts c left join zentra_team_members m on m.id = c.owner_id order by c.created_at`)).rows as Record<string, unknown>[];
    const esc = (v: unknown) => { const s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    zip.file("leads.csv", ["Name,Mobile,Email,Stage,Source,Course,Campaign,Next follow-up,Created,Owner", ...leads.map((r) => Object.values(r).map(esc).join(","))].join("\n"));
    // Uploaded files (Zentra's own storage), up to a size limit.
    const docs = await db.select({ id: schema.documents.id, name: schema.documents.name, path: schema.documents.path, size: schema.documents.size }).from(schema.documents).where(eq(schema.documents.storage, "local"));
    let bytes = 0, skipped = 0;
    for (const d of docs) {
      if (!d.path) continue;
      if (bytes + d.size > MAX_FILES_BYTES) { skipped++; continue; }
      try { zip.file(`files/${d.id}-${d.name.replace(/[\\/]/g, "_")}`, await fs.promises.readFile(resolveFile(publicId, d.path))); bytes += d.size; } catch { skipped++; }
    }
    const created = new Date();
    zip.file("README.txt", `Zentra backup of ${companyName}\nCreated ${created.toISOString()}\n\ndata/*.json  every record of this company (passwords and access tokens are never included)\nleads.csv    the leads, for Excel\nfiles/       uploaded files${skipped ? ` (${skipped} skipped: over the ${MAX_FILES_BYTES / 1048576} MB limit or missing)` : ""}\n\nTo restore, send this file to your Zentra provider.\n`);
    zip.file("manifest.json", JSON.stringify({ app: "Zentra", company: companyName, created, counts, files: { included: docs.length - skipped, skipped } }, null, 2));
    const slug = companyName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "company";
    const name = `zentra-${slug}-${created.toISOString().slice(0, 16).replace(/[:T]/g, "-")}.zip`;
    return { name, prefix: `zentra-${slug}-`, buffer: await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } }) };
  });
}

const graph = (token: string) => async (url: string, init: RequestInit = {}) => {
  const res = await fetch(url.startsWith("http") ? url : `https://graph.microsoft.com/v1.0${url}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  if (res.status === 204) return null;
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(400, `OneDrive: ${j?.error?.message ?? res.status}`);
  return j;
};

/** Uploads to OneDrive in chunks (any size), into the chosen folder, then keeps only the newest `keep`. */
async function uploadAndPrune(token: string, folder: string, file: { name: string; prefix: string; buffer: Buffer }, keep: number) {
  const g = graph(token);
  const dir = folder.replace(/[\\/:*?"<>|]+/g, "-").trim() || "Zentra backups";
  await g("/me/drive/root/children", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: dir, folder: {}, "@microsoft.graph.conflictBehavior": "replace" }) }).catch(() => null);
  const target = `/me/drive/root:/${encodeURIComponent(dir)}/${encodeURIComponent(file.name)}:`;
  const session = await g(`${target}/createUploadSession`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename" } }) });
  const CHUNK = 320 * 1024 * 20; // 6.25 MB, a multiple of 320 KiB as OneDrive requires
  for (let start = 0; start < file.buffer.length; start += CHUNK) {
    const part = file.buffer.subarray(start, Math.min(start + CHUNK, file.buffer.length));
    const res = await fetch(session.uploadUrl, { method: "PUT", headers: { "Content-Length": String(part.length), "Content-Range": `bytes ${start}-${start + part.length - 1}/${file.buffer.length}` }, body: new Uint8Array(part) });
    if (!res.ok && res.status !== 202) throw new HttpError(400, `OneDrive upload stopped (${res.status}).`);
  }
  const list = await g(`/me/drive/root:/${encodeURIComponent(dir)}:/children?$select=id,name&$top=999`);
  const ours = ((list?.value ?? []) as { id: string; name: string }[]).filter((x) => x.name.startsWith(file.prefix) && x.name.endsWith(".zip")).sort((a, b) => b.name.localeCompare(a.name));
  for (const old of ours.slice(keep)) await g(`/me/drive/items/${old.id}`, { method: "DELETE" }).catch(() => null);
  return dir;
}

/** Backs one company up to its OneDrive now. Records the outcome on the company's settings. */
export async function runOnedriveBackup(tenantId: number, company: string, publicId: string) {
  const s = await withTenant(tenantId, async () => (await db.select().from(S))[0]);
  if (!s?.onedriveTokenEnc) throw new HttpError(400, "Connect OneDrive first.");
  if (!onedriveConfigured()) throw new HttpError(400, "OneDrive isn't set up on this server yet.");
  try {
    const tok = await msToken({ grant_type: "refresh_token", refresh_token: open(s.onedriveTokenEnc) });
    if (tok.refresh_token) await withTenant(tenantId, () => db.update(S).set({ onedriveTokenEnc: seal(tok.refresh_token!) }).where(eq(S.tenantId, tenantId)));
    const file = await buildBackup(tenantId, company, publicId);
    const dir = await uploadAndPrune(tok.access_token, s.backupFolder, file, s.backupKeep);
    const status = `Saved ${file.name} (${(file.buffer.length / 1048576).toFixed(1)} MB) to OneDrive › ${dir}`;
    await withTenant(tenantId, () => db.update(S).set({ backupLastAt: new Date(), backupLastStatus: status }).where(eq(S.tenantId, tenantId)));
    return status;
  } catch (e) {
    const msg = `Failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500);
    await withTenant(tenantId, () => db.update(S).set({ backupLastStatus: msg }).where(eq(S.tenantId, tenantId))).catch(() => {});
    throw e;
  }
}

/** Hourly: companies whose scheduled backup is due (daily / weekly / monthly, after 2 am server time). */
export async function backupJob() {
  if (!onedriveConfigured()) return;
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: process.env.APP_TIMEZONE || "Australia/Melbourne" }).format(now));
  if (hour < 2) return;
  const T = schema.tenants;
  const rows = await asSystem(() => db.select({ tenantId: S.tenantId, freq: S.backupFrequency, last: S.backupLastAt, status: S.backupLastStatus, name: T.name, publicId: T.publicId, tstatus: T.status })
    .from(S).innerJoin(T, eq(T.id, S.tenantId)).where(ne(S.backupFrequency, "off")));
  for (const r of rows) {
    const last = r.last ? +r.last : 0;
    const age = (Date.now() - last) / 86400000;
    const due = r.freq === "daily" ? age >= 0.95 : r.freq === "weekly" ? age >= 6.95 : !r.last || r.last.getMonth() !== now.getMonth() || r.last.getFullYear() !== now.getFullYear();
    // After a failure, try again at most every 6 hours.
    const failedRecently = r.status?.startsWith("Failed") && r.last && Date.now() - last < 6 * 3600_000;
    if (!due || failedRecently || r.tstatus === "suspended") continue;
    await runOnedriveBackup(r.tenantId, r.name, r.publicId).catch((e) => console.error("[backup]", r.tenantId, e instanceof Error ? e.message : e));
  }
}
