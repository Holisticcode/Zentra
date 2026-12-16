import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import { addDays, dayLabel, dayTime, time, today, ymd } from '@/lib/format';
import { eventForm } from '@/lib/events';
import { useSession } from '@/lib/session';
import type { CalItem } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Icon } from '@/ui/Icon';
import { Month } from '@/ui/DatePick';
import { Editor, type Form } from '@/ui/Editor';
import { Select } from '@/ui/Select';
import { ChoiceSheet, Sheet } from '@/ui/Sheet';
import { Avatar, Button, Card, Chip, ChipRow, Divider, Empty, ErrorNote, Screen, Segmented, Text } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { AgendaRow, agendaColor, KIND_COLOR } from '@/ui/rows';

// Tasks carry a plain date; meetings and follow-ups carry a time, shown on the phone's own day.
const dayOf = (a: CalItem) => (a.kind === 'task' ? a.start.slice(0, 10) : ymd(new Date(a.start)));
const KINDS: [string, string, (a: CalItem) => boolean][] = [
  ['meetings', 'Meetings', (a) => a.kind === 'event'],
  ['follow', 'Follow-ups', (a) => a.kind === 'follow_up'],
  ['tasks', 'Tasks', (a) => a.kind === 'task' && a.taskStatus !== 'done' && a.taskStatus !== 'closed'],
  ['done', 'Done tasks', (a) => a.kind === 'task' && (a.taskStatus === 'done' || a.taskStatus === 'closed')],
];
const KIND_DOT: Record<string, string> = { meetings: KIND_COLOR.meeting, follow: KIND_COLOR.follow_up, tasks: KIND_COLOR.task, done: KIND_COLOR.done };

export default function CalendarTab() {
  const { c } = useTheme();
  const { home, can } = useSession();
  const [day, setDay] = useState(today());
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [person, setPerson] = useState<string | null>(null); // null: me, '': everyone
  const [view, setView] = useState<'month' | 'week'>('month');
  const [form, setForm] = useState<Form | null>(null);
  const [shownEvent, setShownEvent] = useState<CalItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [hide, setHide] = useState<Record<string, boolean>>({});

  // The whole visible grid: a week either side of the month.
  const at = new Date(`${day}T00:00:00`), monday = addDays(at, -((at.getDay() + 6) % 7));
  const from = view === 'week' ? monday : addDays(month, -7), to = view === 'week' ? addDays(monday, 7) : addDays(new Date(month.getFullYear(), month.getMonth() + 1, 1), 8);
  const whose = person ?? home?.me.id ?? '';
  const who = whose ? `&who=${whose}` : '';
  const { data, error, loading, refreshing, pull, reload } = useApi<CalItem[]>(home ? `/api/events?from=${from.toISOString()}&to=${to.toISOString()}${who}` : null);

  const shown = useMemo(() => (data ?? []).filter((a) => !KINDS.some(([k, , test]) => hide[k] && test(a))), [data, hide]);
  const marks = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const a of shown) { const k = dayOf(a); const col = agendaColor(a); (m[k] ??= []).includes(col) || m[k].push(col); }
    return m;
  }, [shown]);
  const on = (k: string) => shown.filter((a) => dayOf(a) === k).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
  const days = view === 'week' ? Array.from({ length: 7 }, (_, i) => ymd(addDays(monday, i))) : [day];
  const open = (a: CalItem) => (a.kind === 'event' ? () => setShownEvent(a) : undefined);
  const go = (n: number) => { const d = addDays(at, n * 7); setDay(ymd(d)); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const people = (shownEvent?.memberIds ?? []).map((id) => home?.team.find((m) => m.id === id)).filter((m) => !!m);

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Calendar' }} />
      <Screen onRefresh={pull} refreshing={refreshing}>
        {can('calendar', 2) && (
          <Select label="Calendar" value={whose} onChange={setPerson} options={[...(home?.me.id ? [{ id: home.me.id, name: 'My calendar' }] : []), { id: '', name: 'Everyone' }, ...(home?.team ?? []).filter((m) => m.id !== home?.me.id).map((m) => ({ id: m.id, name: m.name }))]} />
        )}
        <Segmented value={view} onChange={setView} options={[['month', 'Month'], ['week', 'Week']]} />
        {view === 'month' ? <Month value={day} onPick={setDay} marks={marks} onMonth={setMonth} /> : (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous week" hitSlop={12} onPress={() => go(-1)}><Icon name="back" size={20} color={c.brand} /></Pressable>
            <Text v="strong">{monday.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – {addDays(monday, 6).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next week" hitSlop={12} onPress={() => go(1)}><Icon name="chevron" size={20} color={c.brand} /></Pressable>
          </View>
        )}
        {/* Tick off what to show, like the legend on the website. */}
        <ChipRow>
          {KINDS.map(([k, label]) => <Chip key={k} label={label} color={KIND_DOT[k]} on={!hide[k]} onPress={() => setHide((h) => ({ ...h, [k]: !h[k] }))} />)}
        </ChipRow>
        {!!error && <ErrorNote text={error} onRetry={pull} />}
        {days.map((day) => { const list = on(day); return <View key={day} style={{ gap: 8 }}>
          <Text v="h2">{dayLabel(day)}{day !== today() && dayLabel(day).length < 10 ? ` · ${new Date(day + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''}</Text>
          <Card pad={false}>
            {loading && !data ? <ActivityIndicator color={c.brand} style={{ padding: 32 }} />
              : list.length ? list.map((a, i) => <View key={a.id}>{i > 0 && <Divider inset={72} />}<AgendaRow a={a} onPress={open(a)} /></View>)
              : view === 'week' ? <Text v="small" tone="ink3" style={{ padding: 14 }}>Nothing planned</Text> : <Empty icon="today" title="Nothing on this day" body="Meetings, follow-ups and task due dates show here." />}
          </Card>
        </View>; })}
      </Screen>
      {adding && <ChoiceSheet title={`Add on ${dayLabel(day)}`} close={() => setAdding(false)} options={[{ id: 'event', name: 'Meeting or event', icon: 'event' }, { id: 'task', name: 'Task', icon: 'taskAdd' }]}
        onPick={(k) => (k === 'task' ? router.push({ pathname: '/task/new', params: { due: day } }) : setForm(eventForm({ day })))} />}
      {shownEvent && (
        <Sheet title={shownEvent.title} close={() => setShownEvent(null)} footer={<>
          {!!shownEvent.contactId && can('leads') && <Button label="Open lead" kind="secondary" style={{ flex: 1 }} onPress={() => { const id = shownEvent.contactId; setShownEvent(null); router.push(`/lead/${id}`); }} />}
          <Button label="Edit" style={{ flex: 1 }} onPress={() => { const e = shownEvent; setShownEvent(null); setTimeout(() => setForm(eventForm(e)), Platform.OS === 'ios' ? 450 : 0); }} />
        </>}>
          <Text tone="ink2">{shownEvent.allDay ? `${dayLabel(shownEvent.start)}, all day` : `${dayTime(shownEvent.start)} – ${ymd(new Date(shownEvent.start)) === ymd(new Date(shownEvent.end)) ? time(shownEvent.end) : dayTime(shownEvent.end)}`}</Text>
          {!!shownEvent.contactName && <Text>With {shownEvent.contactName}</Text>}
          {!!shownEvent.location && <Text selectable>{shownEvent.location}</Text>}
          {!!shownEvent.description && <Text selectable>{shownEvent.description}</Text>}
          {people.map((m) => <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Avatar name={m.name} color={m.color} size={30} /><Text>{m.name}</Text></View>)}
        </Sheet>
      )}
      {form && <Editor form={form} close={() => setForm(null)} refresh={() => void reload()} />}
    <Pressable onPress={() => (can('tasks') ? setAdding(true) : setForm(eventForm({ day })))} accessibilityRole="button" accessibilityLabel="Add to this day"
style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: Platform.OS === 'ios' ? 100 : 24, width: 56, height: 56, borderRadius: 28, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } })}>
<Icon name="add" size={28} color="#fff" />
</Pressable>
</View>
  );
}
