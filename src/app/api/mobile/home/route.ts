import { NextResponse } from "next/server";
import { and, count, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, tenantApi } from "@/lib/auth";
import { listContacts } from "@/lib/queries";
import { listTasks } from "@/lib/tasks";
import { calendarItems } from "@/lib/calendar";
import { getSettings } from "@/lib/settings";
import { CALL_OUTCOMES, CLOSED_STAGES, STAGES } from "@/lib/constants";
import { licenceState } from "@/lib/licence";
import { payUrl } from "@/lib/billing";

export const dynamic = "force-dynamic";

/**
 * Everything the phone app needs to start and to draw its Home tab, in one call: who you are, the
 * company's look, stages and team, and today's numbers. Each part follows the same permissions as the website.
 */
export const GET = tenantApi(async (_req, me) => {
  const s = await getSettings();
  const team = await db.select({ id: schema.teamMembers.id, name: schema.teamMembers.name, color: schema.teamMembers.color, canLogin: schema.teamMembers.canLogin })
    .from(schema.teamMembers).orderBy(schema.teamMembers.name);
  const leads = can(me, "leads", 1);
  const n = async (f: Record<string, string>) => (await listContacts({ ...f, per: "1" })).total;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: process.env.APP_TIMEZONE || "Australia/Melbourne" });

  const myTasks = can(me, "tasks", 1) && me.id ? await listTasks(me, { assignee: me.id, state: "open" }) : [];
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 86400000);
  const agenda = can(me, "calendar", 1) ? await calendarItems(me, start, end, me.id ?? undefined) : [];
  const [{ unread }] = me.id ? await db.select({ unread: count() }).from(schema.notifications).where(and(eq(schema.notifications.memberId, me.id), isNull(schema.notifications.readAt))) : [{ unread: 0 }];

  return NextResponse.json({
    me: { id: me.id, name: me.name, email: me.email, role: me.roleName, isOwner: me.role === "owner", perms: me.perms },
    company: { id: me.tenant.id, name: s.companyName || me.tenant.name, brandColor: s.brandColor, logo: s.logoDataUrl ? `/api/logo/${me.tenant.publicId}` : null, country: me.tenant.country },
    callOutcomes: CALL_OUTCOMES,
    companies: me.companies,
    stages: STAGES.map((x) => ({ key: x.key, color: x.color, hint: x.hint, closed: CLOSED_STAGES.includes(x.key) })),
    team: team.filter((m) => m.canLogin),
    counts: {
      newToday: leads ? await n({ created: "today" }) : null,
      followupsToday: leads ? await n({ followup: "today" }) : null,
      followupsOverdue: leads ? await n({ followup: "overdue" }) : null,
      uncalled: leads ? await n({ followup: "uncalled" }) : null,
      tasksToday: myTasks.filter((t) => t.dueDate === today).length,
      tasksOverdue: myTasks.filter((t) => t.dueDate && t.dueDate < today).length,
      tasksOpen: myTasks.length,
      unread,
    },
    agenda: agenda.sort((a, b) => a.start.localeCompare(b.start)).slice(0, 12),
    recentLeads: leads ? (await listContacts({ per: "6", sort: "created" })).items.map((c) => ({
      id: c.id, fullName: c.fullName, stage: c.stage, phone: c.phone, email: c.email, course: c.course, source: c.source, createdAt: c.createdAt, nextFollowUp: c.nextFollowUp,
    })) : [],
    today,
    // Same as the website's top banner: due = yellow (5 days before), overdue = red (5 days after, then it stops).
    licence: (() => { const l = licenceState(me.tenant); return { payment: l.payment, daysLeft: l.daysLeft, graceLeft: l.graceLeft, validUntil: me.tenant.validUntil, payUrl: payUrl(me.tenant) }; })(),
  });
});
