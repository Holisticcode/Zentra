// Builds what some screens need from the website's existing APIs, so the website itself needs no changes.
import type { Config } from '@/ui/admin/common';
import { api } from './api';
import { BEST_TIME, BRAND_PRESETS, IMPORT_TYPES, MODULES, OUTCOME_REASONS, SOURCES, TEMPLATE_VARS, WHEN_TO_START } from './fixed-lists';
import type { Home, Lead } from './types';

type Master = { id: string; kind: string; name: string; active: boolean };
type Metric = { target: number | null; achieved: number };
type Forecast = { rows: { scope: string; scopeId: string; label: string; metrics: Record<'leads' | 'enrolments' | 'revenue' | 'calls', Metric> }[] };

/** The choices used in forms, and the currency for people whose role can read the company settings. */
export async function extras(h: Home): Promise<{ lists: Home['lists']; money: { currency?: string; locale?: string } }> {
  const settings = h.me.isOwner || ['cfg_company', 'cfg_emails', 'cfg_integrations'].some((k) => (h.me.perms[k] ?? 0) >= 2);
  const [masters, s] = await Promise.all([
    api<Master[]>('/api/config/master'),
    settings ? api<{ currency?: string; locale?: string }>('/api/settings').catch(() => null) : null,
  ]);
  const of = (kind: string) => masters.filter((m) => m.active && m.kind === kind);
  const names = (kind: string) => of(kind).map((m) => m.name);
  return {
    lists: {
      outcomes: names('lead_outcome').length ? names('lead_outcome') : OUTCOME_REASONS, sources: SOURCES, enquirySources: names('lead_source'),
      courses: names('course'), whenToStart: WHEN_TO_START, bestTime: BEST_TIME, taskTypes: of('task_type').map(({ id, name }) => ({ id, name })),
    },
    money: s ? { currency: s.currency, locale: s.locale } : {},
  };
}

/** What the configuration pages need besides their own data. */
export async function siteConfig(): Promise<Config> {
  const roles = await api<{ id: string; name: string }[]>('/api/config/roles');
  return { seats: null, hooks: null, roles: roles.map(({ id, name }) => ({ id, name })), modules: MODULES, importTypes: IMPORT_TYPES, brandPresets: BRAND_PRESETS, templateVars: TEMPLATE_VARS };
}

const PER = 200, MAX_PAGES = 50, DAY = 86400000;
const tally = (keys: (string | null | undefined)[]) => {
  const m = new Map<string, number>();
  for (const k of keys) if (k) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Leads created since a moment, newest first. */
async function leadsSince(since: number) {
  const all = new Map<string, Lead>(); // by id: a lead that arrives meanwhile shifts the pages
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { items } = await api<{ items: Lead[] }>(`/api/contacts?per=${PER}&page=${page}&sort=createdAt&dir=desc`);
    for (const l of items) if (+new Date(l.createdAt) >= since) all.set(l.id, l);
    if (items.length < PER || +new Date(items[items.length - 1].createdAt) < since) return [...all.values()];
  }
  throw new Error('There are too many leads for this period. Choose a shorter one.');
}

/** The website's dashboard numbers. The website works these out inside its page, so here they come from its lead, forecast and campaign lists. */
export async function dashboard(days: number, home: Home) {
  const n = (q: string) => api<{ total: number }>(`/api/contacts?per=1&${q}`).then((r) => r.total);
  const now = Date.now(), month = home.today.slice(0, 7), year = month.slice(0, 4);
  const back = (by: number) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 - by, 1)).toISOString().slice(0, 7); };
  const recent = [back(2), back(1), month];
  const yearMonths = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`); // later months can have targets already
  const periods = [...new Set([...recent, ...yearMonths])];
  const openStages = home.stages.filter((s) => !s.closed).map((s) => s.key).join(',');

  const [rows, newWeek, notCalled, dueToday, overdue, enrolledMonth, openPipeline, forecasts, contacted] = await Promise.all([
    leadsSince(now - Math.max(days, 30) * DAY),
    n('created=week'), n('followup=uncalled'), n('followup=today'), n('followup=overdue'), n('created=enrolled-month'), n(`stage=${encodeURIComponent(openStages)}`),
    Promise.all(periods.map((p) => api<Forecast>(`/api/forecasts?period=${p}`))),
    Promise.all(recent.map((p) => api<{ rows: { contacted: number }[] }>(`/api/campaigns?from=${p}&to=${p}`).then((r) => r.rows.reduce((a, x) => a + x.contacted, 0)))),
  ]);

  const company = (p: string) => forecasts[periods.indexOf(p)].rows.find((r) => r.scope === 'company')!.metrics;
  const yearly = (k: 'leads' | 'revenue') => {
    const all = yearMonths.map((p) => company(p)[k]), targets = all.flatMap((x) => (x.target === null ? [] : [x.target]));
    return { target: targets.length ? targets.reduce((a, x) => a + x, 0) : null, achieved: all.reduce((a, x) => a + x.achieved, 0) };
  };

  const shown = rows.filter((l) => +new Date(l.createdAt) >= now - days * DAY);
  const stage = (k: string) => shown.filter((l) => l.stage === k).length;
  const enrolled = stage('Enrolled'), closed = home.stages.filter((s) => s.closed).reduce((a, s) => a + stage(s.key), 0);

  const daily = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(now); d.setDate(d.getDate() - 29 + i);
    return { date: dayKey(d), label: d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), Meta: 0, Google: 0, Other: 0 };
  });
  const byDay = new Map(daily.map((d) => [d.date, d]));
  for (const l of rows) { const d = byDay.get(dayKey(new Date(l.createdAt))); if (d) d[l.source === 'Meta' || l.source === 'Google' ? l.source : 'Other']++; }

  const owners = new Map<string, { id: string; name: string; leads: number; enrolled: number; calls: number }>();
  for (const l of shown) {
    if (!l.owner) continue;
    const o = owners.get(l.owner.id) ?? { id: l.owner.id, name: l.owner.name, leads: 0, enrolled: 0, calls: 0 };
    o.leads++; o.calls += l.callAttempts; if (l.stage === 'Enrolled') o.enrolled++;
    owners.set(o.id, o);
  }
  const reps = forecasts[periods.indexOf(month)].rows.filter((r) => r.scope === 'member')
    .map((r) => ({ id: r.scopeId, name: r.label, leads: r.metrics.leads.achieved, enrolments: r.metrics.enrolments.achieved, revenue: r.metrics.revenue.achieved, calls: r.metrics.calls.achieved }))
    .filter((r) => r.leads + r.enrolments + r.revenue + r.calls > 0)
    .sort((a, b) => b.enrolments - a.enrolments || b.revenue - a.revenue || b.calls - a.calls).slice(0, 6);

  return {
    overview: {
      total: shown.length,
      kpis: { newWeek, notCalled, dueToday, overdue, enrolledMonth, conversion: closed ? enrolled / closed : 0 },
      stages: home.stages.map((s) => ({ stage: s.key, count: stage(s.key) })),
      outcomes: tally(shown.map((l) => l.outcomeReason)).map(([outcome, count]) => ({ outcome, count })),
      sources: tally(shown.map((l) => l.source)).map(([source, count]) => ({ source, count })),
      daily, owners: [...owners.values()],
    },
    sales: {
      year, tiles: { openPipeline, revenueMonth: company(month).revenue.achieved },
      leadTarget: yearly('leads'), revenueTarget: yearly('revenue'),
      last3: recent.map((p, i) => { const m = company(p); return { period: p, leads: m.leads.achieved, contacted: contacted[i], enrolled: m.enrolments.achieved, revenue: m.revenue.achieved, calls: m.calls.achieved }; }),
      reps,
    },
  };
}
