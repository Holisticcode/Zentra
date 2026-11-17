import { platformPage } from "@/lib/auth";
import { AccountView } from "./AccountView";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const me = await platformPage(async (a) => a);
  return <AccountView me={me} />;
}
