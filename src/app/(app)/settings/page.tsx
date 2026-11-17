import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { getPublicSettings } from "@/lib/settings";
import { listMaster, listRoles, listTeam } from "@/lib/queries";
import { tenantPage } from "@/lib/auth";
import { FULL } from "@/lib/permissions";
import { SettingsView } from "./SettingsView";
import { canOpenTab } from "./tabs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Config" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "" } = await searchParams;
  return tenantPage(async (me) => {
    // Only owners can create companies.
    const perms = me.role === "owner" && !me.support ? { ...FULL, __owner: 1 } : me.role === "owner" ? FULL : me.perms;
    const may = (key: string) => canOpenTab(perms, key);
    const none = async () => [] as never[];
    // Only what the pages this person can open need is loaded (and sent to the browser).
    const [settings, team, templates, webhooks, syncs, emails, roles, masters] = await Promise.all([
      getPublicSettings(),
      may("team") || may("roles") ? listTeam() : none(),
      may("emails") ? db.select().from(schema.emailTemplates).orderBy(schema.emailTemplates.name) : none(),
      may("log") ? db.select().from(schema.webhookLogs).orderBy(desc(schema.webhookLogs.createdAt)).limit(40) : none(),
      may("log") ? db.query.syncEvents.findMany({ orderBy: desc(schema.syncEvents.createdAt), limit: 40, with: { contact: { columns: { fullName: true, id: true } } } }) : none(),
      may("log") ? db.query.emailLogs.findMany({ orderBy: desc(schema.emailLogs.createdAt), limit: 40, with: { contact: { columns: { fullName: true, id: true } } } }) : none(),
      may("team") || may("roles") ? listRoles() : none(),
      may("team") || may("master") ? listMaster() : none(),
    ]);
    const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
    const hooks = may("integrations")
      ? { meta: `${appUrl}/api/webhooks/meta/${me.tenant.webhookToken}`, google: `${appUrl}/api/webhooks/google/${me.tenant.webhookToken}` }
      : { meta: "", google: "" };
    return (
      <SettingsView
        tab={tab}
        perms={perms}
        settings={JSON.parse(JSON.stringify(settings))}
        team={JSON.parse(JSON.stringify(team))}
        templates={JSON.parse(JSON.stringify(templates))}
        logs={JSON.parse(JSON.stringify({ webhooks, syncs, emails }))}
        hooks={hooks}
        seats={{ used: team.filter((m) => m.canLogin).length, max: me.tenant.maxUsers }}
        me={{ id: me.id, role: me.role }}
        roles={JSON.parse(JSON.stringify(roles))}
        masters={JSON.parse(JSON.stringify(masters))}
      />
    );
  }, { admin: true });
}
