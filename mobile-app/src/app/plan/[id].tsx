import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { api } from '@/lib/api';
import { ask } from '@/lib/ask';
import { shareFile, upload } from '@/lib/files';
import { addDays, dayLabel, dayTime, today, ymd } from '@/lib/format';
import { open } from '@/lib/modules';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { Allowed } from '@/ui/Allowed';
import { Month } from '@/ui/DatePick';
import { Editor, type Form } from '@/ui/Editor';
import { Icon } from '@/ui/Icon';
import { Button, Card, Divider, ErrorNote, Loading, Pill, Screen, Segmented, Text, tap } from '@/ui/kit';
import { ChoiceSheet, type Choice } from '@/ui/Sheet';
import { space, useTheme } from '@/ui/theme';

const KINDS: Record<string, [string, string]> = { post: ['Post', '#2563EB'], reel: ['Reel', '#DB2777'], story: ['Story', '#7C3AED'], meeting: ['Meeting', '#CA8A04'], task: ['Task', '#0F766E'], note: ['Note', '#64748B'] };
type Item = { id: string; title: string; kind: string; day: string; atTime: string | null; notes: string | null; done: boolean; remindAt: string | null };
type Day = { day: string; note: string | null; remindAt: string | null; managerBy: string | null; managerAt: string | null; clientBy: string | null; clientAt: string | null };
type PlanFile = { id: string; name: string; day: string };
type Plan = {
  project: { id: string; name: string; clientName: string | null; status: string; priority: string; ownerId: string | null; color: string; memberIds: string[] };
  items: Item[]; days: Day[]; files: PlanFile[];
};
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
const firstOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

export default function PlanScreen() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  return <Allowed perm="planner"><Page key={id} id={id} title={title ?? 'Plan'} /></Allowed>;
}

function Page({ id, title }: { id: string; title: string }) {
  const { c } = useTheme();
  const { home, can } = useSession();
  const [day, setDay] = useState(today());
  const [month, setMonth] = useState(() => firstOf(new Date()));
  const [view, setView] = useState<'week' | 'month'>('week');
  const [form, setForm] = useState<Form | null>(null);
  const [menu, setMenu] = useState<string | null>(null); // the day whose menu is open
  const [busy, setBusy] = useState('');

  const at = new Date(`${day}T12:00:00`), monday = addDays(at, -((at.getDay() + 6) % 7));
  const from = ymd(view === 'week' ? monday : addDays(month, -7));
  const to = ymd(view === 'week' ? addDays(monday, 6) : addDays(new Date(month.getFullYear(), month.getMonth() + 1, 1), 7));
  const base = `/api/planner/${encodeURIComponent(id)}`;
  const { data, setData, error, loading, refreshing, pull, reload } = useApi<Plan>(`${base}?from=${from}&to=${to}`);
  const p = data?.project;
  const approver = can('planner', 2) || (!!p?.ownerId && p.ownerId === home?.me.id);

  const run = async (key: string, failed: string, job: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(key);
    try { await job(); await reload(); } catch (e) { Alert.alert(failed, (e as Error).message); }
    setBusy('');
  };
  const tick = async (i: Item) => {
    const mark = (done: boolean) => setData((d) => d && { ...d, items: d.items.map((x) => (x.id === i.id ? { ...x, done } : x)) });
    mark(!i.done); tap(i.done ? 'light' : 'success');
    try { await api(`/api/planner/items/${i.id}`, { method: 'PATCH', json: { done: !i.done } }); } catch (e) { mark(i.done); Alert.alert('Not changed', (e as Error).message); }
  };
  const itemForm = (i: Partial<Item> & { day: string }): Form => ({
    title: i.id ? 'Edit item' : `Plan for ${dayLabel(i.day)}`, fields: 'kind title day:day! atTime:clock notes:long remindAt:time', labels: { kind: 'Type', atTime: 'Time', remindAt: 'Remind me' },
    choices: { kind: Object.entries(KINDS).map(([k, [name]]) => ({ id: k, name })) },
    values: { kind: i.kind ?? 'post', title: i.title ?? '', day: i.day, atTime: i.atTime ?? null, notes: i.notes ?? '', remindAt: i.remindAt ?? null },
    path: i.id ? `/api/planner/items/${i.id}` : base, method: i.id ? 'PATCH' : 'POST', label: i.id ? 'Save' : 'Add to plan',
    remove: i.id ? { label: 'Delete item', title: `Delete “${i.title}”?`, run: () => api(`/api/planner/items/${i.id}`, { method: 'DELETE' }) } : undefined,
  });
  const noteForm = (k: string): Form => {
    const d = data?.days.find((x) => x.day === k);
    return { title: `Note for ${dayLabel(k)}`, fields: 'note:long remindAt:time', labels: { remindAt: 'Remind people' }, values: { day: k, note: d?.note ?? '', remindAt: d?.remindAt ?? null }, path: base, method: 'PUT' };
  };
  const projectForm = (): Form => ({
    title: 'Edit project', fields: 'name:name clientName:name status:live|paused|done priority:critical|high|normal|low ownerId:team memberIds:many', labels: { clientName: 'Client', ownerId: 'Owner', memberIds: 'People' },
    values: { id: p!.id, name: p!.name, clientName: p!.clientName ?? '', status: p!.status, priority: p!.priority, ownerId: p!.ownerId, memberIds: p!.memberIds, color: p!.color }, path: '/api/planner',
  });

  const menuDay = data?.days.find((x) => x.day === menu);
  const actions: Choice[] = [
    { id: 'note', name: menuDay?.note || menuDay?.remindAt ? 'Edit note and reminder' : 'Add a note or reminder', icon: 'note' }, { id: 'file', name: 'Attach a file', icon: 'attach' },
    ...(approver ? [{ id: 'manager', name: menuDay?.managerBy ? 'Remove manager approval' : 'Approve as manager', icon: 'check' as const }] : []),
    { id: 'client', name: menuDay?.clientBy ? 'Remove client approval' : 'Mark approved by client', icon: 'check' },
  ];
  const act = (a: string) => {
    const k = menu!;
    if (a === 'note') setForm(noteForm(k));
    else if (a === 'file') void run('file', 'Not attached', () => upload(`${base}/files`, { day: k }));
    else void run(a, 'Not changed', () => api(base, { method: 'PUT', json: { day: k, [a]: !(a === 'manager' ? menuDay?.managerBy : menuDay?.clientBy) } }));
  };

  const go = (n: number) => { const d = addDays(at, n * 7); setDay(ymd(d)); setMonth(firstOf(d)); };
  const days = view === 'week' ? Array.from({ length: 7 }, (_, i) => ymd(addDays(monday, i))) : [day];
  const marks: Record<string, string[]> = {};
  for (const i of data?.items ?? []) (marks[i.day] ??= []).push(KINDS[i.kind]?.[1] ?? c.ink3);
  const left = (data?.items ?? []).filter((i) => !i.done && days.includes(i.day)).length;

  return (
    <>
      <Stack.Screen options={{ title: p?.name ?? title, headerRight: () => p && <Pressable onPress={() => setForm(projectForm())} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit project" style={{ paddingHorizontal: 12 }}><Text v="small" tone="brand" style={{ fontWeight: '700' }}>Edit</Text></Pressable> }} />
      <Screen onRefresh={() => void pull()} refreshing={refreshing}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text v="small" tone="ink2" style={{ flex: 1 }}>{[p?.clientName, data && `${left} to do`].filter(Boolean).join(' · ')}</Text>
          <Button label="Client links" icon="share" size="sm" kind="secondary" onPress={() => open('shares', id, 'Client links')} />
        </View>
        <Segmented value={view} onChange={setView} options={[['week', 'Week'], ['month', 'Month']]} />
        {view === 'month' ? <Month value={day} onPick={setDay} marks={marks} onMonth={setMonth} /> : (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous week" hitSlop={12} onPress={() => go(-1)}><Icon name="back" size={20} color={c.brand} /></Pressable>
            <Text v="strong">{monday.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – {addDays(monday, 6).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next week" hitSlop={12} onPress={() => go(1)}><Icon name="chevron" size={20} color={c.brand} /></Pressable>
          </View>
        )}
        {!!error && <ErrorNote text={error} onRetry={reload} />}
        {loading && !data && <Loading />}
        {data && days.map((k) => {
          const items = data.items.filter((i) => i.day === k), d = data.days.find((x) => x.day === k), files = data.files.filter((f) => f.day === k);
          return (
            <Card key={k} pad={false}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: space.lg, paddingVertical: 12 }}>
                <View style={{ flex: 1 }}><Text v="h2" tone={k === today() ? 'brand' : 'ink'}>{dayLabel(k)}</Text><Text v="caption" tone="ink3">{new Date(`${k}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</Text></View>
                <Pressable onPress={() => { tap(); setMenu(k); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={`More for ${dayLabel(k)}`}><Icon name="more" size={22} color={c.ink2} /></Pressable>
                <Pressable onPress={() => { tap(); setForm(itemForm({ day: k })); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Add to ${dayLabel(k)}`}><Icon name="add" size={24} color={c.brand} /></Pressable>
              </View>
              {(d?.managerBy || d?.clientBy) && (
                <View style={{ gap: 6, paddingHorizontal: space.lg, paddingBottom: 12 }}>
                  {d.managerBy && <Pill label={`Manager approved · ${d.managerBy}`} color={c.ok} />}
                  {d.clientBy && <Pill label={`Client approved · ${d.clientBy}`} color={c.ok} />}
                </View>
              )}
              {(!!d?.note || !!d?.remindAt) && (
                <Pressable onPress={() => setForm(noteForm(k))} accessibilityRole="button" style={{ paddingHorizontal: space.lg, paddingBottom: 12, gap: 2 }}>
                  {!!d.note && <Text v="small" tone="ink2">{d.note}</Text>}{!!d.remindAt && <Text v="caption" tone="ink3">Reminder {dayTime(d.remindAt)}</Text>}
                </Pressable>
              )}
              {items.map((i) => {
                const [kind, color] = KINDS[i.kind] ?? [i.kind, c.ink3];
                return (
                  <View key={i.id}>
                    <Divider inset={space.lg} />
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 12 }}>
                      <Pressable onPress={() => void tick(i)} hitSlop={8} accessibilityRole="checkbox" accessibilityLabel={`${i.title} done`} accessibilityState={{ checked: i.done }}><Icon name={i.done ? 'check' : 'circle'} size={24} color={i.done ? c.ok : c.ink3} /></Pressable>
                      <Pressable onPress={() => { tap(); setForm(itemForm(i)); }} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, paddingVertical: 12, paddingHorizontal: 12, gap: 3, opacity: pressed ? 0.6 : 1 })}>
                        <Text v="strong" tone={i.done ? 'ink3' : 'ink'} style={i.done && { textDecorationLine: 'line-through' }}>{i.title}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /><Text v="caption" tone="ink3">{[kind, i.atTime && clock(i.atTime), i.remindAt && 'Reminder set'].filter(Boolean).join(' · ')}</Text></View>
                        {!!i.notes && <Text v="small" tone="ink2" numberOfLines={3}>{i.notes}</Text>}
                      </Pressable>
                    </View>
                  </View>
                );
              })}
              {!items.length && <Text v="small" tone="ink3" style={{ paddingHorizontal: space.lg, paddingBottom: 14 }}>Nothing planned</Text>}
              {files.map((f) => (
                <View key={f.id}>
                  <Divider inset={space.lg} />
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.lg, minHeight: 46 }}>
                    <Icon name="attach" size={16} color={c.brand} />
                    <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Open or share ${f.name}`} onPress={() => void shareFile(`${base}/files/${f.id}`, f.name).catch((e: Error) => Alert.alert('Couldn’t open the file', e.message))}><Text v="small" numberOfLines={1}>{f.name}</Text></Pressable>
                    <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`} onPress={() => ask(`Remove ${f.name}?`, 'It’s removed for everyone.', 'Remove', () => void run('file', 'Not removed', () => api(`${base}/files?file=${f.id}`, { method: 'DELETE' })))}><Icon name="close" size={15} color={c.ink3} /></Pressable>
                  </View>
                </View>
              ))}
            </Card>
          );
        })}
      </Screen>
      {menu && <ChoiceSheet title={dayLabel(menu)} options={actions} close={() => setMenu(null)} onPick={act} />}
      {form && <Editor form={form} close={() => setForm(null)} refresh={() => void reload()} />}
    </>
  );
}
