import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import { addDays, dayLabel, today, ymd } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { CalItem } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Icon } from '@/ui/Icon';
import { Month } from '@/ui/DatePick';
import { Card, Chip, ChipRow, Divider, Empty, ErrorNote, Screen, Text } from '@/ui/kit';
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
  const [mine, setMine] = useState(true);
  const [hide, setHide] = useState<Record<string, boolean>>({});

  // The whole visible grid: a week either side of the month.
  const from = addDays(month, -7), to = addDays(new Date(month.getFullYear(), month.getMonth() + 1, 1), 8);
  const who = mine && home?.me.id ? `&who=${home.me.id}` : '';
  const { data, error, loading, refreshing, pull } = useApi<CalItem[]>(home ? `/api/events?from=${from.toISOString()}&to=${to.toISOString()}${who}` : null);

  const shown = useMemo(() => (data ?? []).filter((a) => !KINDS.some(([k, , test]) => hide[k] && test(a))), [data, hide]);
  const marks = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const a of shown) { const k = dayOf(a); const col = agendaColor(a); (m[k] ??= []).includes(col) || m[k].push(col); }
    return m;
  }, [shown]);
  const list = shown.filter((a) => dayOf(a) === day).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Calendar' }} />
      <Screen onRefresh={pull} refreshing={refreshing}>
        {can('calendar', 2) && (
          <ChipRow>
            <Chip label="My calendar" on={mine} onPress={() => setMine(true)} />
            <Chip label="Everyone" on={!mine} onPress={() => setMine(false)} />
          </ChipRow>
        )}
        <Month value={day} onPick={setDay} marks={marks} onMonth={setMonth} />
        {/* Tick off what to show, like the legend on the website. */}
        <ChipRow>
          {KINDS.map(([k, label]) => <Chip key={k} label={label} color={KIND_DOT[k]} on={!hide[k]} onPress={() => setHide((h) => ({ ...h, [k]: !h[k] }))} />)}
        </ChipRow>
        {!!error && <ErrorNote text={error} onRetry={pull} />}
        <View style={{ gap: 8 }}>
          <Text v="h2">{dayLabel(day)}{day !== today() && dayLabel(day).length < 10 ? ` · ${new Date(day + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''}</Text>
          <Card pad={false}>
            {loading && !data ? <ActivityIndicator color={c.brand} style={{ padding: 32 }} />
              : list.length ? list.map((a, i) => <View key={a.id}>{i > 0 && <Divider inset={72} />}<AgendaRow a={a} /></View>)
              : <Empty icon="today" title="Nothing on this day" body="Meetings, follow-ups and task due dates show here." />}
          </Card>
        </View>
      </Screen>
    <Pressable onPress={() => router.push({ pathname: '/task/new', params: { due: day } })} accessibilityRole="button" accessibilityLabel="Add a task on this day"
style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: Platform.OS === 'ios' ? 100 : 24, width: 56, height: 56, borderRadius: 28, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } })}>
<Icon name="add" size={28} color="#fff" />
</Pressable>
</View>
  );
}
