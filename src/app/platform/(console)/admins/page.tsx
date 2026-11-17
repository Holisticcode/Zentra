import { platformPage } from "@/lib/auth";
import { db, schema } from "@/db";
import { AdminsView } from "./AdminsView";

export const metadata = { title: "Platform admins" };

export default async function AdminsPage() {
  const { admins, me } = await platformPage(async (me) => {
    const A = schema.platformAdmins;
    const admins = await db.select({ id: A.id, name: A.name, email: A.email, active: A.active, lastLoginAt: A.lastLoginAt, createdAt: A.createdAt }).from(A).orderBy(A.createdAt);
    return { admins, me };
  });
  return <AdminsView admins={JSON.parse(JSON.stringify(admins))} meId={me.id} />;
}
