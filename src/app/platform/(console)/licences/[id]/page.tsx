import { notFound } from "next/navigation";
import { platformPage } from "@/lib/auth";
import { getLicence } from "@/lib/platform";
import { COUNTRIES } from "@/lib/defaults";
import { todayISO } from "@/lib/licence";
import { LicenceDetail } from "./LicenceDetail";

export const metadata = { title: "Licence" };

export default async function LicencePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const data = await platformPage(() => (Number.isInteger(id) ? getLicence(id) : Promise.resolve(null)));
  if (!data) notFound();
  const appUrl = (process.env.APP_URL || "").replace(/\/$/, "");
  return <LicenceDetail data={JSON.parse(JSON.stringify(data))} countries={COUNTRIES} today={todayISO()} payUrl={appUrl + "/pay/" + data.tenant.publicId}
    hooks={{ meta: `${appUrl}/api/webhooks/meta/${data.tenant.webhookToken}`, google: `${appUrl}/api/webhooks/google/${data.tenant.webhookToken}` }} />;
}
