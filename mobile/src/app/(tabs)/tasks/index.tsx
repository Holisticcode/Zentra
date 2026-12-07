import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, SectionList, View } from 'react-native';
import { api } from '@/lib/api';
import { addDays, due, ymd } from '@/lib/format';
import { finished, PRIORITY, STATUS } from '@/lib/labels';
import { useSession } from '@/lib/session';
import type { Project, Task } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Icon } from '@/ui/Icon';
import { Chip, ChipRow, Empty, ErrorNote, Segmented, Text, tap } from '@/ui/kit';
import { radius, space, useTheme } from '@/ui/theme';

export default function TasksTab() {
  const { c } = useTheme();
  const { home, can } = useSession();
  const [state, setState] = useState<'open' | 'completed' | 'all'>('open');
  const [mine, setMine] = useState(true);
  const path = `/api/tasks?state=${state}${mine && home?.me.id ? `&assignee=${home.me.id}` : ''}`;
  const { data, setData, error, loading, refreshing, pull } = useApi<Task[]>(home ? path : null);
  const { data: projects } = useApi<Project[]>('/api/projects');
  const proj = (id: string | null) => projects?.find((p) => p.id === id);

  const sections = useMemo(() => {
    const list = data ?? [];
    if (state !== 'open') return list.length ? [{ title: state === 'completed' ? 'Completed' : 'All tasks', data: list }] : [];
    const t = ymd(new Date()), tm = ymd(addDays(new Date(), 1)), wk = ymd(addDays(new Date(), 7));
    const groups: [string, (x: Task) => boolean][] = [
      ['Overdue', (x) => !!x.dueDate && x.dueDate < t], ['Today', (x) => x.dueDate === t], ['Tomorrow', (x) => x.dueDate === tm],
      ['Next 7 days', (x) => !!x.dueDate && x.dueDate > tm && x.dueDate <= wk], ['Later', (x) => !!x.dueDate && x.dueDate > wk], ['No due date', (x) => !x.dueDate],
    ];
    return groups.map(([title, test]) => ({ title, data: list.filter(test) })).filter((g) => g.data.length);
  }, [data, state]);

  const toggle = async (t: Task) => {
    const next = finished(t.status) ? 'todo' : 'done';
    tap(next === 'done' ? 'success' : 'light');
    setData((d) => d && d.map((x) => (x.id === t.id ? { ...x, status: next } : x)));
    try { await api(`/api/tasks/${t.id}`, { method: 'PATCH', json: { status: next } }); }
    catch { setData((d) => d && d.map((x) => (x.id === t.id ? t : x))); }
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{
        title: 'Tasks',
        }} />
      <SectionList
        style={{ flex: 1, backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior="automatic"
        sections={sections}
        keyExtractor={(t) => t.id}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={c.brand} colors={[c.brand]} />}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 120 }}
        ListHeaderComponent={
          <View style={{ gap: 10, paddingTop: space.sm, paddingBottom: space.sm }}>
            <Segmented value={state} onChange={setState} options={[['open', 'Open'], ['completed', 'Completed'], ['all', 'All']]} />
            {can('tasks', 2) && <ChipRow><Chip label="Mine" on={mine} onPress={() => setMine(true)} /><Chip label="Everyone’s" on={!mine} onPress={() => setMine(false)} /></ChipRow>}
            {!!error && <ErrorNote text={error} onRetry={pull} />}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text v="caption" tone={section.title === 'Overdue' ? 'danger' : 'ink3'} style={{ marginTop: 14, marginBottom: 6, marginLeft: 4, textTransform: 'uppercase', letterSpacing: 0.6 }}>
            {section.title} · {section.data.length}
          </Text>
        )}
        renderItem={({ item: t }) => {
          const d = due(t.dueDate), p = proj(t.projectId), done = finished(t.status), pr = PRIORITY[t.priority];
          return (
            <Pressable onPress={() => { tap(); router.push(`/task/${t.id}`); }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: pressed ? c.surface2 : c.surface, borderRadius: radius.lg, padding: 14, marginBottom: 8 })}>
              <Pressable onPress={() => toggle(t)} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={`Mark ${t.title} ${done ? 'not done' : 'done'}`}>
                <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: done ? 0 : 2, borderColor: pr && t.priority !== 'normal' ? pr.color : c.ink3, backgroundColor: done ? c.ok : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {done && <Icon name="done" size={14} color="#fff" />}
                </View>
              </Pressable>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text v="strong" numberOfLines={2} style={done ? { color: c.ink3, textDecorationLine: 'line-through' } : undefined}>{t.title}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  {d && <Text v="caption" tone={d.late && !done ? 'danger' : d.isToday ? 'brand' : 'ink3'}>{d.label}</Text>}
                  {t.status !== 'todo' && !done && <Text v="caption" style={{ color: STATUS[t.status]?.color }}>{STATUS[t.status]?.label}</Text>}
                  {p && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: p.color }} /><Text v="caption" tone="ink3" numberOfLines={1}>{p.name}</Text></View>}
                  {t.noteCount > 0 && <Text v="caption" tone="ink3">{t.noteCount} note{t.noteCount === 1 ? '' : 's'}</Text>}
                </View>
              </View>
              {pr && (t.priority === 'urgent' || t.priority === 'high') && <Icon name="flag" size={15} color={pr.color} />}
            </Pressable>
          );
        }}
        ListEmptyComponent={loading ? <ActivityIndicator color={c.brand} style={{ marginTop: 40 }} /> : (
          <Empty icon="tasks" title={state === 'completed' ? 'Nothing completed yet' : 'All clear'} body={state === 'open' ? 'No open tasks. Tap + to add one.' : undefined} />
        )}
      />
    <Pressable onPress={() => { tap(); router.push('/task/new'); }} accessibilityRole="button" accessibilityLabel="Add a task"
style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: Platform.OS === 'ios' ? 100 : 24, width: 56, height: 56, borderRadius: 28, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } })}>
<Icon name="add" size={28} color="#fff" />
</Pressable>
</View>
  );
}
