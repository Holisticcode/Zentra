import { tenantPage } from "@/lib/auth";
import { MessagesView } from "./MessagesView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Messages" };
export default async function MessagesPage() {
  await tenantPage(async () => null, { perm: ["messages"] });
  return <MessagesView />;
}
