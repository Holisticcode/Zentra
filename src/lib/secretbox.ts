import crypto from "node:crypto";

// Encrypts stored mailbox passwords (AES-256-GCM). The key comes from ENCRYPTION_KEY
// (set by the installer); changing it makes saved mailbox passwords unreadable.
function key() {
  const k = process.env.ENCRYPTION_KEY || process.env.SESSION_SECRET || "dev-only-secret-change-me-please";
  return crypto.createHash("sha256").update("zentra-secretbox:" + k).digest();
}
export function seal(plain: string) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${enc.toString("base64")}`;
}
export function open(sealed: string) {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1") throw new Error("Unknown secret format");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}
