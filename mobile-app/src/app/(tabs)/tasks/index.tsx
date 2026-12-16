import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, RefreshControl, SectionList, View } from 'react-native';
import { api } from '@/lib/api';
import { addDays, due, ymd } from '@/lib/format';
import { finished, PRIORITY, STATUS } from '@/lib/labels';
import { useSession } from '@/lib/session';
import type { Project, Task } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Icon } from '@/ui/Icon';
import { Avatar, Button, Chip, ChipRow, Empty, ErrorNote, Field, Segmented, Text, tap } from '@/ui/kit';
import { radius, space, useTheme } from '@/ui/theme';
import { TimerBar } from '@/ui/TimerBar';
import { usePresence } from '@/lib/presence';
import { Board } from '@/ui/Board';
import { Select } from '@/ui/Select';
import { ChoiceSheet, Sheet } from '@/ui/Sheet';

export default function TasksTab() {
  const { c } = useTheme();
  const { home, can } = useSession();
  const [state, setState] = useState<'open' | 'completed' | 'all'>('open');
  const { refresh: refreshTimer } = usePresence();
  const me = home?.me.id ?? '';
  const [who, setWho] = useState<string | null>(null); // null: me, '': everyone
  const person = who ?? me;
  const [project, setProject] = useState('');
  const [term, setTerm] = useState('');
  const [q, setQ] = useState('');
  const [board, setBoard] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [moving, setMoving] = useState<Task | null>(null);
  useEffect(() => { const t = setTimeout(() => setQ(term.trim()), 300); return () => clearTimeout(t); }, [term]);
  // The board shows every stage except Closed, as on the website.
  const path = '/api/tasks?' + new URLSearchParams(Object.entries({ state: board ? '' : state, assignee: person, project, q }).filter(([, v]) => v)).toString();
  const on = [project, q, who !== null && who !== me && who].filter(Boolean).length;
  const { data, setData, error, loading, refreshing, pull, reload } = useApi<Task[]>(home ? path : null);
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

  const toggle = (t: Task) => setStatus(t, finished(t.status) ? 'todo' : 'done');
  const setStatus = async (t: Task, next: string) => {
    tap(next === 'done' ? 'success' : 'light');
    setData((d) => d && d.map((x) => (x.id === t.id ? { ...x, status: next } : x)));
    try { await api(`/api/tasks/${t.id}`, { method: 'PATCH', json: { status: next } }); refreshTimer(); if (board) await reload(); } // finishing stops its timer and may create the next one
    catch (e) { setData((d) => d && d.map((x) => (x.id === t.id ? t : x))); Alert.alert('Not changed', (e as Error).message); }
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{
        title: 'Tasks',
        headerRight: () => (
          <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center', paddingHorizontal: 12 }}>
            <Pressable onPress={() => setFiltering(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel={on ? `Filters, ${on} on` : 'Filters'} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
              <Icon name="filter" size={22} color={c.brand} />{on > 0 && <Text v="small" tone="brand" style={{ fontWeight: '700' }}>{on}</Text>}
            </Pressable>
            <Pressable onPress={() => { tap(); setBoard(!board); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={board ? 'Show as a list' : 'Show as a board'}><Icon name={board ? 'list' : 'dashboard'} size={21} color={c.brand} /></Pressable>
          </View>
        ),
      }} />
      {board ? (
        <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: space.sm, gap: 10 }}>
          <View style={{ paddingHorizontal: space.lg, gap: 10 }}>
            {can('tasks', 2) && <ChipRow><Chip label="Mine" on={person === me} onPress={() => setWho(me)} /><Chip label="Everyone’s" on={!person} onPress={() => setWho('')} /></ChipRow>}
            {!!error && <ErrorNote text={error} onRetry={pull} />}
          </View>
          <Board columns={Object.entries(STATUS).filter(([k]) => k !== 'closed').map(([key, s]) => ({ key, ...s, items: (data ?? []).filter((t) => t.status === key) }))} refreshing={refreshing} onRefresh={() => void pull()} empty={loading ? 'Loading…' : 'No tasks here'}
            card={(t) => {
              const d = due(t.dueDate), p = proj(t.projectId), pr = PRIORITY[t.priority], done = finished(t.status);
              return (
                <Pressable onPress={() => { tap(); router.push(`/task/${t.id}`); }} onLongPress={() => { tap('medium'); setMoving(t); }} accessibilityRole="button" accessibilityLabel={`${t.title}, open`}
                  style={({ pressed }) => ({ backgroundColor: c.surface, borderRadius: radius.md, padding: 12, gap: 8, opacity: pressed ? 0.8 : 1 })}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Text v="strong" numberOfLines={3} style={{ flex: 1 }}>{t.title}</Text>
                    {pr && (t.priority === 'urgent' || t.priority === 'high') && <Icon name="flag" size={15} color={pr.color} />}
                  </View>
                  {p && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: p.color }} /><Text v="caption" tone="ink3" numberOfLines={1}>{p.name}</Text></View>}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text v="caption" tone={d?.late && !done ? 'danger' : d?.isToday ? 'brand' : 'ink3'} style={{ flex: 1 }}>{d?.label ?? 'No due date'}</Text>
                    {t.assigneeIds.slice(0, 3).map((id) => { const m = home?.team.find((x) => x.id === id); return m && <Avatar key={id} name={m.name} color={m.color} size={22} />; })}
                    <Pressable onPress={() => { tap(); setMoving(t); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Move ${t.title}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Text v="caption" tone="brand" style={{ fontWeight: '700' }}>Move</Text><Icon name="move" size={14} color={c.brand} /></Pressable>
                  </View>
                </Pressable>
              );
            }} />
        </View>
      ) : (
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
            <TimerBar />
            <Segmented value={state} onChange={setState} options={[['open', 'Open'], ['completed', 'Completed'], ['all', 'All']]} />
            {can('tasks', 2) && <ChipRow><Chip label="Mine" on={person === me} onPress={() => setWho(me)} /><Chip label="Everyone’s" on={!person} onPress={() => setWho('')} /></ChipRow>}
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
          <Empty icon="tasks" title={on ? 'No tasks match' : state === 'completed' ? 'Nothing completed yet' : 'All clear'} body={on ? 'Try clearing a filter.' : state === 'open' ? 'No open tasks. Tap + to add one.' : undefined} />
        )}
      />
      )}
      {moving && <ChoiceSheet title={`Move “${moving.title}” to`} value={moving.status} close={() => setMoving(null)} options={Object.entries(STATUS).map(([id, s]) => ({ id, name: s.label, color: s.color }))} onPick={(k) => void setStatus(moving, k)} />}
      {filtering && (
        <Sheet title="Filter tasks" close={() => setFiltering(false)} footer={<><Button label="Clear" kind="ghost" onPress={() => { setWho(me); setProject(''); setTerm(''); }} /><Button label="Done" style={{ flex: 1 }} onPress={() => setFiltering(false)} /></>}>
          <Field label="Title contains" value={term} onChangeText={setTerm} autoCorrect={false} />
          {can('tasks', 2) && <Select label="Whose" value={person} onChange={setWho} options={[{ id: '', name: 'Everyone’s' }, ...(home?.team ?? []).map((m) => ({ id: m.id, name: m.id === me ? 'Mine' : m.name }))]} />}
          <Select label="Project" value={project} onChange={setProject} options={[{ id: '', name: 'Any project' }, { id: 'none', name: 'No project' }, ...(projects ?? []).filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.code ? `${p.code} · ${p.name}` : p.name }))]} />
        </Sheet>
      )}
    <Pressable onPress={() => { tap(); router.push('/task/new'); }} accessibilityRole="button" accessibilityLabel="Add a task"
style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: Platform.OS === 'ios' ? 100 : 24, width: 56, height: 56, borderRadius: 28, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } })}>
<Icon name="add" size={28} color="#fff" />
</Pressable>
</View>
  );
}
