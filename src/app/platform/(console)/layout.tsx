import { platformPage } from "@/lib/auth";
import { ToastProvider } from "@/components/ui";
import { PlatformHeader } from "../Header";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Zentra Platform", template: "%s · Zentra Platform" } };

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const admin = await platformPage(async (a) => a);
  return (
    <ToastProvider>
      <div className="min-h-dvh bg-canvas">
        <PlatformHeader name={admin.name} />
        <main className="mx-auto max-w-[1400px] px-4 py-8 md:px-8 md:py-10">{children}</main>
      </div>
    </ToastProvider>
  );
}
