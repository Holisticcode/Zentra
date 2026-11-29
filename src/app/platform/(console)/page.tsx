import { platformPage } from "@/lib/auth";
import { listLicences } from "@/lib/platform";
import { COUNTRIES } from "@/lib/defaults";
import { addMonths, todayISO } from "@/lib/licence";
import { LicencesView } from "./LicencesView";

export const metadata = { title: "Licences" };

export default async function LicencesPage() {
  const rows = await platformPage(() => listLicences());
  return <LicencesView rows={rows} countries={COUNTRIES} defaultUntil={addMonths(todayISO(), 12)} today={todayISO()} />;
}
