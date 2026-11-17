import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { homePath } from "@/lib/permissions";

/** Sends each person to the first page their role in this company can open. */
export default async function Home() {
  const me = await getMe();
  if (!me) redirect("/login");
  redirect(homePath(me.perms, me.role === "owner"));
}
