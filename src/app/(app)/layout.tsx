import { Suspense } from "react";
import { getSettings } from "@/lib/settings";
import { listMaster, listTeam } from "@/lib/queries";
import { tenantPage, isAdmin } from "@/lib/auth";
import { FULL, level } from "@/lib/permissions";
import { licenceState } from "@/lib/licence";
import { payUrl } from "@/lib/billing";
import { Shell } from "@/components/Shell";
import { WorkspaceProvider } from "@/components/workspace";
import { ToastProvider } from "@/components/ui";
import { ContactDrawer } from "@/components/ContactDrawer";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ws = await tenantPage(async (me) => {
    const [s, team, masters] = await Promise.all([getSettings(), listTeam(), listMaster()]);
    const perms = me.role === "owner" || me.support ? FULL : Object.fromEntries(Object.keys(FULL).map((k) => [k, level(me.perms, k)]));
    const lic = licenceState(me.tenant);
    return {
      companyName: s.companyName, logoDataUrl: s.logoDataUrl, brandColor: s.brandColor, timezone: s.timezone, locale: s.locale,
      team: JSON.parse(JSON.stringify(team)),
      me: { id: me.id, name: me.name, email: me.email, role: me.role, roleName: me.roleName, isAdmin: isAdmin(me), support: me.support?.adminName ?? null, perms, departmentId: me.departmentId },
      masters: masters.map((m) => ({ id: m.id, kind: m.kind, name: m.name, data: m.data, active: m.active })),
      currency: s.currency,
      licence: { status: lic.status, daysLeft: lic.daysLeft, validUntil: me.tenant.validUntil, payment: lic.payment, graceLeft: lic.graceLeft, payUrl: payUrl(me.tenant) },
      tenantId: me.tenant.id,
      companies: me.companies,
    };
  });
  return (
    <WorkspaceProvider value={ws}>
      <ToastProvider>
        <Suspense>
          <Shell>{children}</Shell>
          <ContactDrawer />
        </Suspense>
      </ToastProvider>
    </WorkspaceProvider>
  );
}
