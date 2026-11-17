import { platformPage } from "@/lib/auth";
import { backupDir, listBackups } from "@/lib/platform";
import { BackupsView } from "./BackupsView";

export const metadata = { title: "Backups" };

export default async function BackupsPage() {
  await platformPage(async () => null);
  return <BackupsView files={listBackups()} dir={backupDir()} />;
}
