// Turns the Issues page's project key into who may do what: p:<project> (this company's project),
// s:<share> (shared with you from another company), r:<share> (shared with you from Taskboard).
import { eq } from "drizzle-orm";
import { db, schema, withTenant } from "@/db";
import { HttpError, can, inCompany, type Me } from "./auth";
import { emailVouched } from "./identity";
import { shareAccess, type Access } from "./issues";

export type Target = { kind: "local"; access: Access; run: <T>(fn: () => Promise<T>) => Promise<T> } | { kind: "remote"; shareId: string; email: string };

export async function target(me: Me, key: string | null): Promise<Target> {
  const k = String(key ?? "");
  if (k.startsWith("p:")) {
    if (!can(me, "issues", 1)) throw new HttpError(403, "Your role doesn't include Issues. Ask your admin.");
    const projectId = k.slice(2);
    const ok = await inCompany(me, () => db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, projectId)));
    if (!ok.length) throw new HttpError(404, "Project not found");
    const access: Access = { tenantId: me.tenant.id, projectId, who: { ref: `m:${me.id}`, name: me.name }, side: "team", me };
    if (!me.id) access.who = { ref: "m:support", name: me.name };
    return { kind: "local", access, run: (fn) => inCompany(me, fn) };
  }
  if (k.startsWith("s:")) {
    if (!me.userId) throw new HttpError(403, "Support sessions can't open shared projects.");
    const access = await shareAccess(me.userId, me.name, k.slice(2));
    return { kind: "local", access, run: (fn) => withTenant(access.tenantId, fn) };
  }
  if (k.startsWith("r:")) {
    if (!me.email) throw new HttpError(403, "Support sessions can't open shared projects.");
    if (!me.userId || !(await emailVouched(me.userId))) throw new HttpError(403, "Your email hasn't been confirmed yet. Contact your Zentra provider.");
    return { kind: "remote", shareId: k.slice(2), email: me.email };
  }
  throw new HttpError(400, "Pick a project.");
}
