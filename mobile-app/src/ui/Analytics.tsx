// The number pages: dashboard, insights, forecasts, campaigns, reports, team and revenue.
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { api } from '@/lib/api';
import { ask } from '@/lib/ask';
import { dayLabel, dayTime, duration, time } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Bars, ChartCard, Columns, count, Heat, Nothing, Progress, Table, Tiles, useSeries, type TableData } from './charts';
import type { Form } from './Editor';
import { Avatar, Button, Card, Divider, Empty, Pill, Row, Text, tap } from './kit';
import { Select } from './Select';
import { space, useTheme } from './theme';

// Report answers are read as they come; each page checks the part it needs is there.
type Data = any;
type Props = { d: Data; period: string; edit: (f: Form) => void; refresh: () => void };

const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');
const monthName = (p: string, long = false) => new Date(`${p}-15T12:00:00`).toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' });
const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const mins = (m: number | null) => (m === null ? '–' : m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 6) / 10} h` : `${Math.round(m / 1440)} days`);
const leads = (followup: string) => router.push({ pathname: '/leads', params: { followup } });

/** Money in the company's currency. Long amounts are shortened so they fit. */
function useMoney() {
  const { home } = useSession();
  const { currency, locale } = home?.company ?? {};
  return (n: number) => {
    const [v, unit] = Math.abs(n) >= 1e6 ? [n / 1e6, 'M'] : Math.abs(n) >= 1e5 ? [n / 1e3, 'K'] : [n, ''];
    const digits = unit ? 1 : Number.isInteger(n) ? 0 : 2; // cents only when there are some
    try { return v.toLocaleString(locale, { ...(currency ? { style: 'currency' as const, currency } : {}), minimumFractionDigits: unit ? 0 : digits, maximumFractionDigits: digits }) + unit; }
    catch { return v.toLocaleString(undefined, { maximumFractionDigits: digits }) + unit; }
  };
}

export function Analytics({ k, ...p }: Props & { k: string }) {
  const { d } = p;
  if (k === 'dashboard' && d.overview) return <Dashboard {...p} />;
  if (k === 'insights' && d.funnel) return <Insights {...p} />;
  if (k === 'forecasts' && d.rows) return <Forecasts {...p} />;
  if (k === 'campaigns' && d.rows) return <Campaigns {...p} />;
  if (k === 'team' && d.people) return <Team {...p} />;
  if (k === 'revenue' && Array.isArray(d)) return <Revenue {...p} />;
  if (k === 'reports') return <Reports {...p} />;
  return null;
}

function Dashboard({ d }: Props) {
  const { can } = useSession();
  const money = useMoney(), colors = useSeries();
  const { overview: o, sales: s } = d, see = can('leads');
  const last3: TableData = { head: ['Month', 'Leads', 'Contacted', 'Enrolled', 'Revenue', 'Calls'], rows: s.last3.map((m: Data) => [monthName(m.period), m.leads, m.contacted, m.enrolled, money(m.revenue), m.calls]) };
  return (
    <>
      <Tiles items={[
        { label: 'New leads this week', value: count(o.kpis.newWeek) }, { label: 'Not called yet', value: count(o.kpis.notCalled), onPress: see ? () => leads('uncalled') : undefined },
        { label: 'Follow-ups due today', value: count(o.kpis.dueToday), onPress: see ? () => leads('today') : undefined }, { label: 'Overdue follow-ups', value: count(o.kpis.overdue), tone: o.kpis.overdue ? 'danger' : undefined, onPress: see ? () => leads('overdue') : undefined },
        { label: 'Enrolled this month', value: count(o.kpis.enrolledMonth) }, { label: 'Closed leads that enrolled', value: `${Math.round(o.kpis.conversion * 100)}%` },
        { label: 'Open leads', value: count(s.tiles.openPipeline) }, { label: 'Revenue this month', value: money(s.tiles.revenueMonth) },
      ]} />
      <ChartCard title="New leads by day, last 30 days" table={{ head: ['Day', 'Meta', 'Google', 'Other'], rows: o.daily.map((x: Data) => [x.label, x.Meta, x.Google, x.Other]) }}>
        <Columns data={o.daily.map((x: Data) => ({ label: x.label, values: [x.Meta, x.Google, x.Other] }))} series={['Meta', 'Google', 'Other'].map((name, i) => ({ name, color: colors[i] }))} />
      </ChartCard>
      <ChartCard title="Leads by stage"><Bars rows={o.stages.map((x: Data) => ({ label: x.stage, value: x.count, note: pct(x.count, o.total) }))} limit={12} /></ChartCard>
      <ChartCard title="Where leads come from"><Bars rows={o.sources.map((x: Data) => ({ label: x.source, value: x.count, note: pct(x.count, o.total) }))} /></ChartCard>
      <ChartCard title={`${s.year} targets`} sub="Whole company, so far this year">
        <Progress label="Leads" {...s.leadTarget} /><Progress label="Revenue" {...s.revenueTarget} format={money} />
      </ChartCard>
      <ChartCard title="Last three months"><Table {...last3} /></ChartCard>
      {o.outcomes.length > 0 && <ChartCard title="Outcomes"><Bars rows={o.outcomes.map((x: Data) => ({ label: x.outcome, value: x.count }))} /></ChartCard>}
      {s.reps.length > 0 && <ChartCard title="Team this month"><Table head={['Person', 'Leads', 'Enrolled', 'Revenue', 'Calls']} rows={s.reps.map((r: Data) => [r.name, r.leads, r.enrolments, money(r.revenue), r.calls])} /></ChartCard>}
      {o.owners.length > 0 && <ChartCard title="Leads by owner" table={{ head: ['Person', 'Leads', 'Enrolled', 'Calls'], rows: o.owners.map((x: Data) => [x.name, x.leads, x.enrolled, x.calls]) }}><Bars rows={[...o.owners].sort((a: Data, b: Data) => b.leads - a.leads).map((x: Data) => ({ label: x.name, value: x.leads, note: `${count(x.enrolled)} enrolled` }))} /></ChartCard>}
    </>
  );
}

function Insights({ d }: Props) {
  const { home } = useSession();
  const order = (home?.stages ?? []).map((s) => s.key);
  const funnel = [...d.funnel].sort((a: Data, b: Data) => order.indexOf(a.stage) - order.indexOf(b.stage));
  const total = funnel.reduce((a: number, x: Data) => a + x.n, 0);
  const reasons = Object.entries(d.lostTrend.reduce((a: Record<string, number>, x: Data) => ({ ...a, [x.reason]: (a[x.reason] ?? 0) + x.n }), {}) as Record<string, number>).sort((a, b) => b[1] - a[1]);
  const months = [...new Set(d.lostTrend.map((x: Data) => x.period as string))] as string[];
  const p = d.projection;
  return (
    <>
      <Tiles items={[
        { label: 'Leads expected this month', value: count(p.projectedLeads), sub: `${count(p.leads)} so far, day ${d.dayOfMonth} of ${d.daysInMonth}` }, { label: 'Enrolments expected', value: count(p.projectedEnrolled), sub: `${count(p.enrolled)} so far` },
        { label: 'Usual time to first call', value: mins(d.speed?.median_min ?? null), sub: d.speed?.total ? `${pct(d.speed.within_hour, d.speed.total)} within an hour` : 'Last 30 days' }, { label: 'Calls before enrolling', value: d.callsToEnrol === null ? '–' : String(d.callsToEnrol), sub: 'Average, last 90 days' },
        { label: 'Open leads gone quiet', value: count(d.stale), sub: 'No contact for 7 days', tone: d.stale ? 'danger' : undefined },
      ]} />
      <ChartCard title="Where leads are now" sub="Leads added in the last 90 days"><Bars rows={funnel.map((x: Data) => ({ label: x.stage, value: x.n, note: pct(x.n, total) }))} limit={12} /></ChartCard>
      <ChartCard title="When leads arrive" sub="Last 90 days"><Heat cells={d.heat} what="leads" /></ChartCard>
      <ChartCard title="Which sources enrol" sub="Last 90 days" table={{ head: ['Source', 'Leads', 'Enrolled', 'Lost', 'Enrol rate'], rows: d.sourceQuality.map((x: Data) => [x.source, x.leads, x.enrolled, x.lost, pct(x.enrolled, x.leads)]) }}>
        <Bars rows={d.sourceQuality.map((x: Data) => ({ label: x.source, value: x.leads, note: `${pct(x.enrolled, x.leads)} enrolled` }))} />
      </ChartCard>
      <ChartCard title="Why leads are lost" sub="Last six months" table={{ head: ['Reason', ...months.map((m) => monthName(m))], rows: reasons.map(([r]) => [r, ...months.map((m) => d.lostTrend.find((x: Data) => x.period === m && x.reason === r)?.n ?? 0)]) }}>
        <Bars rows={reasons.map(([label, value]) => ({ label, value }))} />
      </ChartCard>
      {d.topCampaigns.length > 0 && <ChartCard title="Top campaigns" sub="Last three months"><Bars rows={d.topCampaigns.map((x: Data) => ({ label: x.campaign, value: x.leads, note: `${count(x.enrolled)} enrolled` }))} /></ChartCard>}
    </>
  );
}

const METRICS = [['leads', 'Leads'], ['enrolments', 'Enrolments'], ['revenue', 'Revenue'], ['calls', 'Calls']] as const;
function Forecasts({ d, period, edit, refresh }: Props) {
  const { can } = useSession();
  const money = useMoney();
  const [busy, setBusy] = useState(false);
  const manage = can('forecasts', 2);
  const set = (r: Data, metric: string, label: string) => edit({
    title: `${label} target`, hint: `${r.label}, ${monthName(period, true)}. Leave empty for no target.`, fields: 'value:number', labels: { value: 'Target' }, values: { value: r.metrics[metric].target ?? '' },
    submit: (v) => api('/api/forecasts', { json: { period, metric, scope: r.scope, scopeId: r.scopeId, value: v.value === '' || v.value === null ? null : v.value } }),
  });
  const copy = () => ask('Copy last month’s targets?', `Targets already set for ${monthName(period, true)} are replaced where last month had one.`, 'Copy', async () => {
    setBusy(true);
    try {
      const [y, m] = period.split('-').map(Number), before = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
      const old = await api<Data>(`/api/forecasts?period=${before}`);
      const todo = old.rows.flatMap((r: Data) => METRICS.filter(([k]) => r.metrics[k].target !== null).map(([metric]) => ({ period, metric, scope: r.scope, scopeId: r.scopeId, value: r.metrics[metric].target })));
      if (!todo.length) Alert.alert('Nothing to copy', `No targets were set for ${monthName(before, true)}.`);
      for (const json of todo) await api('/api/forecasts', { json });
    } catch (e) { Alert.alert('Not all copied', (e as Error).message); }
    setBusy(false); refresh();
  }, 'default');
  const groups = [['company', ''], ['department', 'Departments'], ['member', 'People']] as const;
  return (
    <>
      {manage && <Button label="Copy last month’s targets" icon="copy" kind="secondary" busy={busy} onPress={copy} />}
      {groups.map(([scope, title]) => {
        const rows = d.rows.filter((r: Data) => r.scope === scope);
        return rows.length ? (
          <View key={scope} style={{ gap: 12 }}>
            {!!title && <Text v="h2">{title}</Text>}
            {rows.map((r: Data) => <Card key={r.scopeId} style={{ gap: 14 }}><Text v="strong">{r.label}</Text>{METRICS.map(([k, label]) => <Progress key={k} label={label} {...r.metrics[k]} format={k === 'revenue' ? money : count} onPress={manage ? () => set(r, k, label) : undefined} />)}</Card>)}
          </View>
        ) : null;
      })}
    </>
  );
}

function Campaigns({ d, period, edit }: Props) {
  const { can } = useSession();
  const money = useMoney();
  const [open, setOpen] = useState('');
  const rows: Data[] = d.rows;
  if (!rows.length) return <Empty icon="flag" title="No campaigns this month" body="Campaigns show here once a lead arrives from an ad." />;
  const sum = (k: string) => rows.reduce((a, r) => a + r[k], 0);
  return (
    <>
      <Tiles items={[{ label: 'Leads', value: count(sum('leads')) }, { label: 'Enrolled', value: count(sum('enrolled')), sub: `${pct(sum('enrolled'), sum('leads'))} of leads` }, { label: 'Spent', value: money(sum('spend')) }, { label: 'Revenue', value: money(sum('revenue')) }]} />
      <ChartCard title="Leads by campaign" table={{ head: ['Campaign', 'Leads', 'Contacted', 'Interested', 'Enrolled', 'Lost', 'Spent', 'Per lead', 'Revenue'], rows: rows.map((r) => [r.campaign, r.leads, r.contacted, r.interested, r.enrolled, r.lost, money(r.spend), r.spend && r.leads ? money(r.spend / r.leads) : '–', money(r.revenue)]) }}>
        <Bars rows={rows.map((r) => ({ label: r.campaign, value: r.leads, note: `${count(r.enrolled)} enrolled` }))} />
      </ChartCard>
      {rows.map((r) => (
        <Card key={r.campaign} style={{ gap: 10 }}>
          <Text v="strong">{r.campaign}</Text>
          <Text v="small" tone="ink2">{[`${count(r.leads)} leads`, `${count(r.enrolled)} enrolled`, `${count(r.lost)} lost`, r.revenue ? `${money(r.revenue)} revenue` : ''].filter(Boolean).join(' · ')}</Text>
          <Text v="small" tone="ink2">{r.spend ? `${money(r.spend)} spent${r.leads ? ` · ${money(r.spend / r.leads)} a lead` : ''}${r.enrolled ? ` · ${money(r.spend / r.enrolled)} an enrolment` : ''}` : 'No spend recorded'}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {can('campaigns', 2) && r.campaign !== '(No campaign)' && <Button label={r.spend ? 'Change spend' : 'Add spend'} size="sm" kind="secondary" onPress={() => edit({ title: 'Ad spend', hint: `${r.campaign}, ${monthName(period, true)}. Leave empty to remove it.`, fields: 'amount:number', labels: { amount: 'Amount spent' }, values: { amount: r.spend || '' }, submit: (v) => api('/api/campaigns', { json: { campaign: r.campaign, period, amount: v.amount === '' ? null : v.amount } }) })} />}
            {r.children.length > 0 && <Button label={open === r.campaign ? 'Hide ads' : 'Show ads'} size="sm" kind="ghost" onPress={() => setOpen(open === r.campaign ? '' : r.campaign)} />}
          </View>
          {open === r.campaign && <Table head={['Ad', 'Leads', 'Enrolled', 'Lost', 'Revenue']} rows={r.children.map((x: Data) => [x.campaign, x.leads, x.enrolled, x.lost, money(x.revenue)])} />}
        </Card>
      ))}
    </>
  );
}

function Revenue({ d, refresh }: Props) {
  const { can } = useSession();
  const money = useMoney();
  if (!d.length) return <Empty icon="trend" title="No revenue this month" />;
  const days = new Map<string, number>();
  for (const { r } of [...d].reverse()) days.set(r.receivedOn, (days.get(r.receivedOn) ?? 0) + Number(r.amount));
  const remove = (id: string, amount: string) => ask(`Delete ${amount}?`, 'It’s taken off revenue totals. This can’t be undone.', 'Delete', async () => { try { await api(`/api/revenue?id=${id}`, { method: 'DELETE' }); refresh(); } catch (e) { Alert.alert('Not deleted', (e as Error).message); } });
  return (
    <>
      <Tiles items={[{ label: 'Received this month', value: money(d.reduce((a: number, x: Data) => a + Number(x.r.amount), 0)) }, { label: 'Payments', value: count(d.length) }]} />
      <ChartCard title="Revenue by day"><Columns format={money} series={[{ name: 'Revenue' }]} data={[...days].map(([k, v]) => ({ label: shortDay(k), values: [Math.max(0, v)] }))} /></ChartCard>
      <Card pad={false}>{d.map(({ r, contactName, memberName }: Data, i: number) => (
        <View key={r.id}>{i > 0 && <Divider inset={space.lg} />}<Row title={`${money(Number(r.amount))}${contactName ? ` · ${contactName}` : ''}`} sub={[shortDay(r.receivedOn), memberName, r.reference, r.note].filter(Boolean).join(' · ')}
          right={can('forecasts', 2) && <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="Delete payment" onPress={() => remove(r.id, money(Number(r.amount)))}><Text v="small" tone="danger">Delete</Text></Pressable>} /></View>
      ))}</Card>
    </>
  );
}

function Team({ d }: Props) {
  const { c } = useTheme();
  const { home, can } = useSession();
  const [open, setOpen] = useState('');
  const [sort, setSort] = useState('name');
  const all: Data[] = d.people;
  const people = [...all].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b[sort] - a[sort]));
  return (
    <>
      <Tiles items={[{ label: 'Online now', value: `${all.filter((p) => p.presence === 'online').length} of ${all.length}` }, { label: 'Working on a task', value: count(all.filter((p) => p.timer).length) }, { label: 'Open tasks', value: count(all.reduce((a, p) => a + p.openTasks, 0)) }, { label: 'Overdue tasks', value: count(all.reduce((a, p) => a + p.overdue, 0)), tone: all.some((p) => p.overdue) ? 'danger' : undefined }]} />
      <ChartCard title="Time worked this week" table={{ head: ['Person', 'Worked', 'Away', 'On tasks', 'Finished'], rows: all.map((p) => [p.name, duration(p.workedWeek), duration(p.awayWeek), duration(p.timeWeek), p.closedWeek]) }}>
        <Bars format={duration} rows={[...all].sort((a, b) => b.workedWeek - a.workedWeek).map((p) => ({ label: p.name, value: p.workedWeek, note: `${duration(p.timeWeek)} on tasks` }))} />
      </ChartCard>
      <Select label="Order people by" value={sort} onChange={setSort} options={[{ id: 'name', name: 'Name' }, { id: 'overdue', name: 'Most overdue' }, { id: 'openTasks', name: 'Most open tasks' }, { id: 'workedWeek', name: 'Most time this week' }]} />
      {people.map((p) => {
        const shown = open === p.id;
        return (
          <Card key={p.id} style={{ gap: 10 }}>
            <Pressable onPress={() => { tap(); setOpen(shown ? '' : p.id); }} accessibilityRole="button" accessibilityLabel={p.name} accessibilityState={{ expanded: shown }} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar name={p.name} color={p.color} />
                <View style={{ flex: 1 }}><Text v="strong">{p.name}</Text>{!!p.designation && <Text v="caption" tone="ink3">{p.designation}</Text>}</View>
                <Pill label={p.presence === 'online' ? 'Online' : p.presence === 'away' ? 'Away' : 'Offline'} color={p.presence === 'online' ? c.ok : p.presence === 'away' ? c.warn : c.ink3} />
              </View>
              {p.timer && <Text v="small" tone="brand" numberOfLines={2}>Working on {p.timer.title} since {time(p.timer.startedAt)}</Text>}
              <Text v="small" tone="ink2">{p.signedInAt ? `In ${time(p.signedInAt)}${p.signedOutAt ? `, out ${time(p.signedOutAt)}` : ''}${p.lateMin ? ` · ${duration(p.lateMin * 60)} late` : ''}` : 'Not signed in today'}</Text>
              <Text v="small" tone={p.overdue ? 'danger' : 'ink2'}>{p.openTasks} open{p.overdue ? ` · ${p.overdue} overdue` : ''} · {p.closedWeek} finished this week</Text>
            </Pressable>
            {shown && (
              <View style={{ gap: 12, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 }}>
                <Text v="small" tone="ink2">This week: {duration(p.workedWeek)} worked, {duration(p.awayWeek)} away</Text>
                {p.days.map((x: Data) => <Text key={x.day} v="caption" tone="ink3">{dayLabel(x.day)} · {time(x.signedInAt)}{x.signedOutAt ? ` to ${time(x.signedOutAt)}` : ''} · {duration(x.worked)}</Text>)}
                {p.tasks.slice(0, 8).map((t: Data) => <Pressable key={t.id} disabled={!can('tasks')} onPress={() => router.push(`/task/${t.id}`)} accessibilityRole="button"><Text v="small" style={{ fontWeight: '600' }}>{t.title}</Text><Text v="caption" tone={t.dueDate && home && t.dueDate < home.today ? 'danger' : 'ink3'}>{[t.dueDate ? `Due ${dayLabel(t.dueDate).replace(/^(Today|Tomorrow|Yesterday)$/, (s) => s.toLowerCase())}` : 'No due date', t.projectName].filter(Boolean).join(' · ')}</Text></Pressable>)}
                {p.tasks.length > 8 && <Text v="caption" tone="ink3">and {p.tasks.length - 8} more</Text>}
                {p.planner.map((e: Data) => <View key={e.id}><Text v="small">{e.title}</Text><Text v="caption" tone="ink3">{dayTime(e.startsAt)}</Text></View>)}
              </View>
            )}
          </Card>
        );
      })}
    </>
  );
}

const orNone = (k: string) => (k === '—' ? 'Not set' : k);
function Reports({ d }: Props) {
  // The type of report is told from its shape, so the last one can stay on screen while the next one loads.
  if (Array.isArray(d)) return (
    <>
      <Tiles items={[{ label: 'Open leads', value: count(d.reduce((a, x) => a + x.open, 0)) }, { label: 'Overdue', value: count(d.reduce((a, x) => a + x.overdue, 0)) }, { label: 'No follow-up set', value: count(d.reduce((a, x) => a + x.noFollowUp, 0)) }, { label: 'Never called', value: count(d.reduce((a, x) => a + x.neverCalled, 0)) }]} />
      <ChartCard title="Overdue follow-ups by owner"><Bars rows={[...d].sort((a, b) => b.overdue - a.overdue).map((x) => ({ label: x.key, value: x.overdue, note: `of ${count(x.open)} open` }))} /></ChartCard>
      <ChartCard title="Everyone"><Table head={['Owner', 'Open', 'Due today', 'Overdue', 'No date', 'Never called']} rows={d.map((x) => [x.key, x.open, x.dueToday, x.overdue, x.noFollowUp, x.neverCalled])} /></ChartCard>
    </>
  );
  if (d.summary) return (
    <>
      <Tiles items={[{ label: 'Worked', value: duration(d.summary.workedSec) }, { label: 'Away', value: duration(d.summary.awaySec) }, { label: 'People', value: count(d.summary.people) }, { label: 'Days', value: count(d.summary.days) }]} />
      <ChartCard title="Time worked by person" table={{ head: ['Person', 'Days', 'Worked', 'Away', 'On tasks', 'A day'], rows: d.byPerson.map((p: Data) => [p.name, p.days, duration(p.workedSec), duration(p.awaySec), duration(p.taskSec), duration(p.avgSec)]) }}>
        <Bars format={duration} rows={d.byPerson.map((p: Data) => ({ label: p.name, value: p.workedSec, note: `${duration(p.avgSec)} a day` }))} />
      </ChartCard>
      <ChartCard title="Day by day"><Table head={['Person', 'Day', 'In', 'Out', 'Worked', 'Away', 'On tasks']} rows={d.daily.map((x: Data) => [x.name, shortDay(x.day), time(x.signedInAt), x.stillOn ? 'Still on' : x.signedOutAt ? time(x.signedOutAt) : '–', duration(x.workedSec), duration(x.awaySec), duration(x.taskSec)])} /></ChartCard>
    </>
  );
  if (d.completed) return (
    <>
      <Tiles items={[{ label: 'Tasks finished', value: count(d.completed.length) }, { label: 'Finished late', value: count(d.completed.filter((t: Data) => t.late).length) }]} />
      <ChartCard title="Finished by person" table={{ head: ['Person', 'Assigned', 'Finished', 'Open', 'Overdue', 'On time', 'Avg. taken', 'Worked'], rows: d.byPerson.map((p: Data) => [p.name, p.assigned, p.completed, p.open, p.overdue, p.onTimePct === null ? '–' : `${p.onTimePct}%`, p.avgTakenSec === null ? '–' : mins(Math.round(p.avgTakenSec / 60)), duration(p.workedSec)]) }}>
        <Bars rows={d.byPerson.map((p: Data) => ({ label: p.name, value: p.completed, note: p.onTimePct === null ? undefined : `${p.onTimePct}% on time` }))} />
      </ChartCard>
      <ChartCard title="Finished tasks"><Table head={['Task', 'Finished', 'Taken', 'Due', 'People']} rows={d.completed.map((t: Data) => [t.title, shortDay(String(t.completedAt).slice(0, 10)), t.takenSec === null ? '–' : mins(Math.round(t.takenSec / 60)), t.dueDate ? shortDay(t.dueDate) + (t.late ? ', late' : '') : '–', t.people.join(', ')])} /></ChartCard>
    </>
  );
  if (d.bySource) {
    const total = d.byStage.reduce((a: number, x: Data) => a + x.n, 0), enrolled = d.byStage.find((x: Data) => x.key === 'Enrolled')?.n ?? 0;
    const card = (title: string, rows: Data[]) => <ChartCard key={title} title={title} table={{ head: ['', 'Leads', 'Contacted', 'Enrolled', 'Lost', 'Enrol rate'], rows: rows.map((x) => [orNone(x.key), x.leads, x.contacted, x.enrolled, x.lost, pct(x.enrolled, x.leads)]) }}><Bars rows={rows.map((x) => ({ label: orNone(x.key), value: x.leads, note: `${pct(x.enrolled, x.leads)} enrolled` }))} /></ChartCard>;
    return (
      <>
        <Tiles items={[{ label: 'Leads added', value: count(total) }, { label: 'Enrolled', value: count(enrolled), sub: `${pct(enrolled, total)} of them` }]} />
        <ChartCard title="Where they are now"><Bars rows={d.byStage.map((x: Data) => ({ label: x.key, value: x.n, note: pct(x.n, total) }))} limit={12} /></ChartCard>
        {card('By source', d.bySource)}{card('By campaign', d.byCampaign)}{card('By owner', d.byOwner)}
      </>
    );
  }
  if (d.byDay) {
    const sum = (k: string) => d.byPerson.reduce((a: number, x: Data) => a + x[k], 0);
    return (
      <>
        <Tiles items={[{ label: 'Calls', value: count(sum('calls')) }, { label: 'Connected', value: pct(sum('connected'), sum('calls')) }, { label: 'Time talking', value: duration(sum('talkSec')) }]} />
        <ChartCard title="Calls by day"><Columns series={[{ name: 'Calls' }]} data={d.byDay.map((x: Data) => ({ label: shortDay(x.day), values: [x.calls] }))} /></ChartCard>
        <ChartCard title="Calls by person" table={{ head: ['Person', 'Calls', 'Connected', 'Talking', 'Average'], rows: d.byPerson.map((x: Data) => [x.key, x.calls, x.connected, duration(x.talkSec), duration(x.avgSec)]) }}><Bars rows={d.byPerson.map((x: Data) => ({ label: x.key, value: x.calls, note: `${count(x.connected)} connected` }))} /></ChartCard>
      </>
    );
  }
  return <Nothing />;
}
