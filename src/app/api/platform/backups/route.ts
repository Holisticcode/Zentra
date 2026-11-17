import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pipeline } from "node:stream/promises";
import { NextResponse } from "next/server";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { backupDir, pgDumpPath } from "@/lib/platform";

/** Full database backup (all companies) into the server's backup folder. */
export const POST = platformApi(async (_req, admin) => {
  const dir = backupDir();
  if (!fs.existsSync(dir)) throw new HttpError(400, `Backup folder ${dir} doesn't exist on this server.`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const file = path.join(dir, `zentra-${stamp}-console.sql.gz`);
  const dump = spawn(pgDumpPath(), ["--no-owner", "--dbname", process.env.DATABASE_URL ?? ""], { stdio: ["ignore", "pipe", "pipe"] });
  let err = "";
  dump.stderr.on("data", (d) => (err += d));
  const exited = new Promise<number>((r) => dump.on("close", r));
  await pipeline(dump.stdout, zlib.createGzip(), fs.createWriteStream(file, { mode: 0o600 }));
  if ((await exited) !== 0) {
    fs.rmSync(file, { force: true });
    throw new HttpError(500, `Backup failed: ${err.trim().split("\n").pop() || "pg_dump error"}`);
  }
  await audit(admin.name, "Created database backup", null, path.basename(file));
  return NextResponse.json({ name: path.basename(file) });
});
