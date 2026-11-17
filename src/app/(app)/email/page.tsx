import { tenantPage } from "@/lib/auth";
import { EmailView } from "./EmailView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Email" };
export default async function EmailPage() {
  await tenantPage(async () => null, { perm: ["email"] });
  return <EmailView />;
}
