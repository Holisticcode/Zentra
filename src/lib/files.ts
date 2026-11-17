import fs from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import crypto from "node:crypto";

export const MAX_UPLOAD = 10 * 1024 * 1024; // matches the web server's request limit
export const filesDir = () => process.env.FILES_DIR || path.join(process.env.BACKUP_DIR ? path.dirname(process.env.BACKUP_DIR) : process.cwd(), "files");

/** Saves an upload under files/<company>/<yyyy-mm>/<random>-<name>. Returns the relative path. */
export async function storeFile(companyPublicId: string, file: File) {
  const safe = file.name.replace(/[^\w.\- ()]+/g, "_").slice(-120) || "file";
  const rel = path.join(companyPublicId, new Date().toISOString().slice(0, 7), `${crypto.randomBytes(8).toString("hex")}-${safe}`);
  const abs = path.join(filesDir(), rel);
  await fs.promises.mkdir(path.dirname(abs), { recursive: true, mode: 0o750 });
  await fs.promises.writeFile(abs, Buffer.from(await file.arrayBuffer()), { mode: 0o640 });
  return rel;
}

/** Resolves a stored path, refusing anything outside this company's folder. */
export function resolveFile(companyPublicId: string, rel: string) {
  const root = path.resolve(filesDir(), companyPublicId);
  const abs = path.resolve(filesDir(), rel);
  if (!abs.startsWith(root + path.sep)) throw new Error("Bad path");
  return abs;
}

/** Streams a stored file back: inline for images and PDFs when asked, otherwise as a download. */
export function sendStoredFile(companyPublicId: string, d: { path: string | null; name: string; mime: string | null }, view = false) {
  const abs = resolveFile(companyPublicId, d.path ?? "");
  if (!fs.existsSync(abs)) return new Response(JSON.stringify({ error: "The file is missing on the server." }), { status: 404, headers: { "Content-Type": "application/json" } });
  const inline = view && /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(d.mime ?? "");
  const stream = fs.createReadStream(abs);
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      "Content-Type": inline ? d.mime! : "application/octet-stream", "Content-Length": String(fs.statSync(abs).size),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(d.name)}`,
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, max-age=3600",
    },
  });
}
