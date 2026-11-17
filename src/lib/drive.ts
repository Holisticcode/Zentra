// Google Drive for a company's documents. Needs GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET
// on the server (one Google Cloud OAuth client for the whole platform); each company connects its own Drive.
import { eq } from "drizzle-orm";
import { currentTenantId, db, schema } from "@/db";
import { HttpError } from "./errors";
import { getSettings } from "./settings";
import { open, seal } from "./secretbox";

export const driveConfigured = () => Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);
export const redirectUri = () => `${(process.env.APP_URL || "").replace(/\/$/, "")}/api/drive/callback`;
const SCOPES = "https://www.googleapis.com/auth/drive openid email";

export function authUrl(state: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "", redirect_uri: redirectUri(), response_type: "code",
    scope: SCOPES, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "", ...body }) });
  const j = await res.json();
  if (!res.ok) throw new HttpError(400, `Google: ${j.error_description ?? j.error ?? res.status}`);
  return j as { access_token: string; refresh_token?: string; id_token?: string };
}

async function accessToken() {
  const s = await getSettings();
  if (!s.driveRefreshToken) throw new HttpError(400, "Google Drive isn't connected.");
  return (await tokenRequest({ grant_type: "refresh_token", refresh_token: open(s.driveRefreshToken) })).access_token;
}

async function gapi(path: string, init: RequestInit = {}) {
  const res = await fetch(`https://www.googleapis.com${path}`, { ...init, headers: { Authorization: `Bearer ${await accessToken()}`, ...(init.headers ?? {}) } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(400, `Google Drive: ${j?.error?.message ?? res.status}`);
  return j;
}

/** OAuth callback: store the refresh token and make (or reuse) a "Zentra – Company" folder. */
export async function finishConnect(code: string, company: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
  if (!t.refresh_token) throw new HttpError(400, "Google didn't return offline access. Remove Zentra from your Google account's third-party access and connect again.");
  let account: string | null = null;
  try { account = JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString()).email ?? null; } catch {}
  await db.update(schema.settings).set({ driveRefreshToken: seal(t.refresh_token), driveAccount: account }).where(eq(schema.settings.tenantId, currentTenantId()));
  const name = `Zentra – ${company}`.replace(/'/g, "");
  const found = await gapi(`/drive/v3/files?q=${encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)`);
  const folderId = found.files?.[0]?.id ?? (await gapi("/drive/v3/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder" }) })).id;
  await db.update(schema.settings).set({ driveFolderId: folderId }).where(eq(schema.settings.tenantId, currentTenantId()));
}

export async function listDrive(folderId?: string) {
  const s = await getSettings();
  const parent = folderId || s.driveFolderId;
  if (!parent) throw new HttpError(400, "Google Drive isn't connected.");
  const q = encodeURIComponent(`'${parent.replace(/'/g, "")}' in parents and trashed=false`);
  const [list, meta] = await Promise.all([
    gapi(`/drive/v3/files?q=${q}&orderBy=folder,name&pageSize=200&fields=files(id,name,mimeType,size,modifiedTime,webViewLink,iconLink)`),
    gapi(`/drive/v3/files/${parent}?fields=id,name,parents`),
  ]);
  return { folder: { id: meta.id, name: meta.name, isRoot: parent === s.driveFolderId }, files: list.files ?? [] };
}

export async function uploadToDrive(file: File, folderId?: string) {
  const s = await getSettings();
  const parent = folderId || s.driveFolderId;
  if (!parent) throw new HttpError(400, "Google Drive isn't connected.");
  const boundary = "zentra" + Date.now();
  const meta = JSON.stringify({ name: file.name, parents: [parent] });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${file.type || "application/octet-stream"}\r\n\r\n`),
    Buffer.from(await file.arrayBuffer()), Buffer.from(`\r\n--${boundary}--`),
  ]);
  return gapi("/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,webViewLink", {
    method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body,
  }) as Promise<{ id: string; name: string; mimeType: string; size?: string; webViewLink: string }>;
}
