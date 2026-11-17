import { tenantPage } from "@/lib/auth";
import { ContactsView } from "./ContactsView";
export const dynamic = "force-dynamic";
export const metadata = { title: "Contacts" };
export default async function Page() {
  await tenantPage(async () => null, { perm: ["leads"] });
  return <ContactsView />;
}
