import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { ago, duration } from '@/lib/format';
import { finished, PRIORITY, STATUS } from '@/lib/labels';
import { useSession } from '@/lib/session';
import type { Project, TaskDetail } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useDraft } from '@/lib/drafts';
import { DatePick } from '@/ui/DatePick';
import { Icon } from '@/ui/Icon';
import { Avatar, Button, Card, Chip, ChipRow, ErrorNote, Loading, Pill, Screen, Section, Text, tap } from '@/ui/kit';
import { alpha, radius, useTheme } from '@/ui/theme';

const ask = (title: string, body: string, ok: string, run: () => void) => {
  if (Platform.OS === 'web') { if (globalThis.confirm?.(`${title}\n\n${body}`)) run(); return; }
  Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: ok, style: 'destructive', onPress: run }]);
};

export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { home, refresh } = useSession();
  const { data: t, setData, error, loading, refreshing, pull } = useApi<TaskDetail>(`/api/tasks/${id}`);
  const { data: projects } = useApi<Project[]>('/api/projects');
  const [busy, setBusy] = useState('');
  const [note, setNote, clearNote] = useDraft(id && `task-note:${id}`); // kept if they leave before adding it
  const [editDue, setEditDue] = useState(false);
  const [pinned, setPinned] = useState<string | null>(null); // editing the pinned notes
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { if (!t?.myTimer || t.myTimer.taskId !== t.id) return; const i = setInterval(() => setTick((x) => x + 1), 30_000); return () => clearInterval(i); }, [t?.myTimer, t?.id]);

  if (loading && !t) return <Loading />;
  if (!t) return <Screen><ErrorNote text={error ?? 'This task no longer exists.'} onRetry={pull} /></Screen>;

  const team = home?.team ?? [];
  const me = home?.me.id;
  const done = finished(t.status);
  const project = projects?.find((p) => p.id === t.projectId);
  const running = t.myTimer?.taskId === t.id;
  const liveSec = t.timeSec + (running && t.myTimer ? Math.max(0, (Date.now() - new Date(t.myTimer.startedAt).getTime()) / 1000) : 0) + tick * 0;

  const save = async (body: Record<string, unknown>, label: string) => {
    setBusy(label);
    try {
      const u = await api<Partial<TaskDetail>>(`/api/tasks/${id}`, { method: 'PATCH', json: body });
      setData((x) => x && { ...x, ...body, ...u, comments: x.comments, myTimer: x.myTimer });
      tap('success'); if ('status' in body) void refresh();
    } catch (e) { Alert.alert('Not saved', (e as Error).message); }
    setBusy('');
  };
  const timer = async () => {
    setBusy('timer');
    try { setData(await api<TaskDetail>(`/api/tasks/${id}/timer`, { json: { action: running ? 'stop' : 'start' } })); tap('medium'); }
    catch (e) { Alert.alert('Timer', (e as Error).message); }
    setBusy('');
  };
  const addNote = async () => {
    setBusy('note');
    try { await api(`/api/tasks/${id}/comments`, { json: { body: note } }); clearNote(); tap('success'); await pull(); }
    catch (e) { Alert.alert('Not saved', (e as Error).message); }
    setBusy('');
  };
  const noteAction = async (method: 'PATCH' | 'DELETE', noteId: string, json?: unknown) => {
    setBusy(noteId);
    try { await api(`/api/tasks/${id}/comments?note=${noteId}`, { method, json }); setEditing(null); tap('success'); await pull(); }
    catch (e) { Alert.alert('Not saved', (e as Error).message); }
    setBusy('');
  };
  const toggleAssignee = (mid: string) => {
    const next = t.assigneeIds.includes(mid) ? t.assigneeIds.filter((x) => x !== mid) : [...t.assigneeIds, mid];
    void save({ assigneeIds: next }, 'people');
  };
  const remove = () => ask('Delete this task?', 'It and its notes are removed for everyone.', 'Delete', async () => {
    try { await api(`/api/tasks/${id}`, { method: 'DELETE' }); tap('warning'); void refresh(); router.back(); }
    catch (e) { Alert.alert('Not deleted', (e as Error).message); }
  });

  return (
    <>
      <Stack.Screen options={{
        title: '',
        headerRight: () => <Pressable onPress={remove} hitSlop={10} accessibilityLabel="Delete task"><Icon name="close" size={20} color={c.ink3} /></Pressable>,
      }} />
      <Screen onRefresh={pull} refreshing={refreshing}>
        {/* Title and the big tick */}
        <View style={{ gap: 10 }}>
          {project && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: project.color }} /><Text v="caption" tone="ink2">{project.code ? `${project.code} · ` : ''}{project.name}</Text></View>}
          <Text v="title" selectable style={done ? { color: c.ink3, textDecorationLine: 'line-through' } : undefined}>{t.title}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Pill label={STATUS[t.status]?.label ?? t.status} color={STATUS[t.status]?.color ?? c.ink3} />
            {PRIORITY[t.priority] && t.priority !== 'normal' && <Pill label={PRIORITY[t.priority].label} color={PRIORITY[t.priority].color} />}
          </View>
        </View>
        <Button label={done ? 'Reopen task' : 'Mark as done'} icon={done ? 'refresh' : 'check'} kind={done ? 'secondary' : 'primary'} busy={busy === 'status'}
          onPress={() => save({ status: done ? 'todo' : 'done' }, 'status')} />

        {/* Time */}
        {!done && (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: alpha(running ? c.ok : c.info, 0.14), alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="clock" size={19} color={running ? c.ok : c.info} />
            </View>
            <View style={{ flex: 1 }}>
              <Text v="caption" tone="ink3">{running ? 'Your timer is running' : 'Time spent'}</Text>
              <Text v="strong">{duration(Math.round(liveSec))}</Text>
            </View>
            {me && t.assigneeIds.includes(me) && <Button label={running ? 'Stop' : 'Start'} size="sm" kind={running ? 'secondary' : 'primary'} busy={busy === 'timer'} onPress={timer} />}
          </Card>
        )}
        {done && t.timeSec > 0 && <Text v="small" tone="ink3">Time spent: {duration(t.timeSec)}</Text>}

        <Section title="Status">
          <ChipRow>{Object.entries(STATUS).map(([k, s]) => <Chip key={k} label={s.label} color={s.color} on={t.status === k} onPress={() => t.status !== k && save({ status: k }, 'status')} />)}</ChipRow>
        </Section>
        <Section title="Priority">
          <ChipRow>{Object.entries(PRIORITY).map(([k, s]) => <Chip key={k} label={s.label} color={s.color} on={t.priority === k} onPress={() => t.priority !== k && save({ priority: k }, 'priority')} />)}</ChipRow>
        </Section>

        <Section title="Due">
          <Card style={{ gap: 12 }}>
            <Pressable onPress={() => setEditDue((e) => !e)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="calendar" size={18} color={c.brand} />
              <Text v="strong" style={{ flex: 1 }}>{t.dueDate ? new Date(t.dueDate + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) : 'No due date'}</Text>
              <Text v="small" tone="brand" style={{ fontWeight: '700' }}>{editDue ? 'Done' : 'Change'}</Text>
            </Pressable>
            {editDue && <DatePick value={t.dueDate} onChange={(v) => { void save({ dueDate: v }, 'due'); setEditDue(false); }} />}
          </Card>
        </Section>

        <Section title="People">
          <ChipRow>
            {team.map((m) => <Chip key={m.id} label={m.id === me ? 'Me' : m.name} color={m.color} on={t.assigneeIds.includes(m.id)} onPress={() => toggleAssignee(m.id)} />)}
          </ChipRow>
        </Section>

        {/* Pinned notes: the brief everyone works from. Only the owner and Task-notes roles change it. */}
        {t.notesHidden ? (
          <Card style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Icon name="lock" size={16} color={c.ink3} />
            <Text v="small" tone="ink3" style={{ flex: 1 }}>Notes on this task were hidden a day after it was closed.</Text>
          </Card>
        ) : (
          <>
            {(!!t.description || t.canManageNotes) && (
              <Section title="Pinned notes" action={t.canManageNotes && pinned === null ? { label: t.description ? 'Edit' : 'Add', onPress: () => setPinned(t.description ?? '') } : undefined}>
                <Card style={{ gap: 10, borderLeftWidth: 3, borderLeftColor: c.warn }}>
                  {pinned !== null ? (
                    <>
                      <TextInput value={pinned} onChangeText={setPinned} multiline autoFocus placeholder="What everyone on this task should know" placeholderTextColor={c.ink3}
                        style={{ minHeight: 90, color: c.ink, fontSize: 16, textAlignVertical: 'top' }} />
                      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
                        <Button label="Cancel" size="sm" kind="ghost" onPress={() => setPinned(null)} />
                        <Button label="Save" size="sm" busy={busy === 'pin'} onPress={async () => { await save({ description: pinned }, 'pin'); setPinned(null); }} />
                      </View>
                    </>
                  ) : t.description ? <Text v="body" selectable>{t.description}</Text> : <Text v="small" tone="ink3">Nothing pinned yet.</Text>}
                </Card>
              </Section>
            )}

            <Section title={`Notes${t.comments.length ? ` · ${t.comments.length}` : ''}`}>
              <Card style={{ gap: 10 }}>
                <TextInput value={note} onChangeText={setNote} placeholder="Add a note or an update…" placeholderTextColor={c.ink3} multiline
                  style={{ minHeight: 64, color: c.ink, fontSize: 16, textAlignVertical: 'top', backgroundColor: c.surface2, borderRadius: radius.md, padding: 12 }} />
                <Button label="Add note" icon="send" size="sm" disabled={!note.trim()} busy={busy === 'note'} onPress={addNote} style={{ alignSelf: 'flex-end' }} />
                {[...t.comments].reverse().map((n) => {
                  const mine = !!me && n.memberId === me;
                  const member = team.find((m) => m.id === n.memberId);
                  return (
                    <View key={n.id} style={{ flexDirection: 'row', gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line }}>
                      <Avatar name={n.author} color={member?.color} size={30} />
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text v="caption" tone="ink3">{n.author} · {ago(n.createdAt)}{n.editedAt ? ' · edited' : ''}</Text>
                        {editing?.id === n.id ? (
                          <>
                            <TextInput value={editing.body} onChangeText={(b) => setEditing({ id: n.id, body: b })} multiline autoFocus
                              style={{ minHeight: 50, color: c.ink, fontSize: 16, textAlignVertical: 'top', backgroundColor: c.surface2, borderRadius: radius.sm, padding: 10 }} />
                            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
                              <Button label="Cancel" size="sm" kind="ghost" onPress={() => setEditing(null)} />
                              <Button label="Save" size="sm" busy={busy === n.id} onPress={() => noteAction('PATCH', n.id, { body: editing.body })} />
                            </View>
                          </>
                        ) : <Text v="body" selectable>{n.body}</Text>}
                        {editing?.id !== n.id && (mine || t.canManageNotes) && (
                          <View style={{ flexDirection: 'row', gap: 16, marginTop: 2 }}>
                            <Pressable hitSlop={6} onPress={() => setEditing({ id: n.id, body: n.body })}><Text v="caption" tone="brand">Edit</Text></Pressable>
                            {t.canManageNotes && <Pressable hitSlop={6} onPress={() => noteAction('PATCH', n.id, { pin: true })}><Text v="caption" tone="brand">Pin</Text></Pressable>}
                            {t.canManageNotes && <Pressable hitSlop={6} onPress={() => ask('Delete this note?', 'It’s removed for everyone.', 'Delete', () => void noteAction('DELETE', n.id))}><Text v="caption" tone="danger">Delete</Text></Pressable>}
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
              </Card>
            </Section>
          </>
        )}
      </Screen>
    </>
  );
}
