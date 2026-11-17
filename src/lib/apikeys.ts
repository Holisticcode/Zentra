import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { asSystem, db, schema, withTenant } from "@/db";
import { HttpError } from "./errors";

const hash = (k: string) => crypto.createHash("sha256").update(k).digest("hex");

/** New key "zk_<8 chars>_<secret>". Only the hash is stored; the key is shown once. Runs inside withTenant. */
export async function createApiKey(name: string, createdBy: string | null) {
  const prefix = crypto.randomBytes(4).toString("hex");
  const key = `zk_${prefix}_${crypto.randomBytes(24).toString("base64url")}`;
  await db.insert(schema.apiKeys).values({ name, prefix: `zk_${prefix}`, keyHash: hash(key), createdBy });
  return key;
}

type V1Handler = (req: NextRequest) => Promise<Response>;
/** Integration endpoint: the API key decides which company the request belongs to. */
export function v1Api(handler: V1Handler) {
  return async (req: NextRequest) => {
    const key = req.headers.get("x-api-key") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!/^zk_[a-f0-9]{8}_[\w-]{20,}$/.test(key)) return NextResponse.json({ error: "Missing or malformed API key" }, { status: 401 });
    const K = schema.apiKeys;
    const found = await asSystem(async () => {
      const [k] = await db.select().from(K).where(eq(K.keyHash, hash(key)));
      if (!k || k.revokedAt) return null;
      const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, k.tenantId));
      if (!t || t.status === "suspended") return null;
      await db.update(K).set({ lastUsedAt: new Date() }).where(eq(K.id, k.id));
      return t;
    });
    if (!found) return NextResponse.json({ error: "Invalid or revoked API key" }, { status: 401 });
    try {
      return await withTenant(found.id, () => handler(req), { publicId: found.publicId, name: found.name });
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(e);
      return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
    }
  };
}
