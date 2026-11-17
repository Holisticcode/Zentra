import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { onedriveConfigured } from "@/lib/backup";

const S = schema.settings;
/** Backup settings for this company (the OneDrive token itself never leaves the server). */
export const GET = tenantApi(async (_req, me) => {
  const [s] = await db.select().from(S).where(eq(S.tenantId, me.tenant.id));
  return NextResponse.json({
    configured: onedriveConfigured(), connected: !!s?.onedriveTokenEnc, account: s?.onedriveAccount ?? null,
    frequency: s?.backupFrequency ?? "off", keep: s?.backupKeep ?? 12, folder: s?.backupFolder ?? "Zentra backups",
    lastAt: s?.backupLastAt ?? null, lastStatus: s?.backupLastStatus ?? null,
  });
});
export const PATCH = tenantApi(async (req, me) => {
  const b = await req.json();
  const d: Partial<typeof S.$inferInsert> = {};
  if ("frequency" in b) { if (!["off", "daily", "weekly", "monthly"].includes(b.frequency)) throw new HttpError(400, "Pick how often."); d.backupFrequency = b.frequency; }
  if ("keep" in b) { const n = Math.round(Number(b.keep)); if (!(n >= 1 && n <= 120)) throw new HttpError(400, "Keep between 1 and 120 backups."); d.backupKeep = n; }
  if ("folder" in b) { const f = String(b.folder ?? "").replace(/[\\/:*?"<>|]+/g, "-").trim(); if (!f) throw new HttpError(400, "Name the folder."); d.backupFolder = f.slice(0, 80); }
  if (b.disconnect) { d.onedriveTokenEnc = null; d.onedriveAccount = null; d.backupFrequency = "off"; }
  if (d.backupFrequency && d.backupFrequency !== "off") {
    const [s] = await db.select({ t: S.onedriveTokenEnc }).from(S).where(eq(S.tenantId, me.tenant.id));
    if (!s?.t) throw new HttpError(400, "Connect OneDrive first.");
  }
  await db.update(S).set(d).where(eq(S.tenantId, me.tenant.id));
  return NextResponse.json({ ok: true });
});
