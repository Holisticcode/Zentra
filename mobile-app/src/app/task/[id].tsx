import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { ask } from '@/lib/ask';
import { ago, dayLabel, duration } from '@/lib/format';
import { finished, PRIORITY, STATUS } from '@/lib/labels';
import { useSession } from '@/lib/session';
import type { Project, TaskDetail } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useDraft } from '@/lib/drafts';
import { usePresence } from '@/lib/presence';
import { shareFile, upload } from '@/lib/files';
import { DatePick } from '@/ui/DatePick';
import { DayField } from '@/ui/DateFields';
import { Repeat, repeatLabel, type RepeatValue } from '@/ui/Repeat';
import { Select } from '@/ui/Select';
import { Sheet } from '@/ui/Sheet';
import { Icon } from '@/ui/Icon';
import { Avatar, Button, Card, Chip, ChipRow, Divider, ErrorNote, Field, Loading, Pill, Row, Screen, Section, Text, tap } from '@/ui/kit';
import { alpha, radius, useTheme } from '@/ui/theme';

export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { home, refresh, can } = useSession();
  const { data: t, setData, error, loading, refreshing, pull, reload } = useApi<TaskDetail>(`/api/tasks/${id}`, '?open=1'); // opening your own task starts your timer
  const { refresh: refreshTimer } = usePresence();
  const { data: projects } = useApi<Project[]>('/api/projects');
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState<({ title: string; projectId: string; typeId: string; startDate: string | null } & RepeatValue) | null>(null);
  const [note, setNote, clearNote] = useDraft(id && `task-note:${id}`); // kept if they leave before adding it
  const [editDue, setEditDue] = useState(false);
  const [pinned, setPinned] = useState<string | null>(null); // editing the pinned notes
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!t?.myTimer || t.myTimer.taskId !== t.id) return; const i = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(i); }, [t?.myTimer, t?.id]);
  // Whichever timer is running now also shows on Home and Tasks.
  const timerOn = t ? t.myTimer?.taskId ?? 'none' : null;
  useEffect(() => { if (timerOn) refreshTimer(); }, [timerOn, refreshTimer]);

  if (loading && !t) return <Loading />;
  if (!t) return <Screen><ErrorNote text={error ?? 'This task no longer exists.'} onRetry={pull} /></Screen>;

  const team = home?.team ?? [];
  const me = home?.me.id;
  const done = finished(t.status);
  const project = projects?.find((p) => p.id === t.projectId);
  const running = t.myTimer?.taskId === t.id;
  const elsewhere = t.myTimer && !running ? t.myTimer.title : '';
  // Added up from the entries, as the website does: timeSec already includes the timer that is running.
  const liveSec = t.entries.reduce((sum, e) => sum + Math.max(0, ((e.endedAt ? new Date(e.endedAt).getTime() : now) - new Date(e.startedAt).getTime()) / 1000), 0);

  const save = async (body: Record<string, unknown>, label: string): Promise<boolean> => {
    setBusy(label);
    try {
      const u = await api<Partial<TaskDetail>>(`/api/tasks/${id}`, { method: 'PATCH', json: body });
      setData((x) => x && { ...x, ...body, ...u, comments: x.comments, myTimer: x.myTimer });
      tap('success'); if ('status' in body) { void refresh(); await reload(); } // finishing a task stops its timer
      setBusy(''); return true;
    } catch (e) { Alert.alert('Not saved', (e as Error).message); }
    setBusy(''); return false;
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
  const attach = async () => {
    setBusy('file');
    try { if (await upload(`/api/tasks/${id}/files`)) { tap('success'); await pull(); } }
    catch (e) { Alert.alert('Not attached', (e as Error).message); }
    setBusy('');
  };
  const openFile = async (f: { id: string; name: string }) => {
    setBusy(f.id);
    try { await shareFile(`/api/tasks/${id}/files/${f.id}`, f.name); }
    catch (e) { Alert.alert('Couldn’t open the file', (e as Error).message); }
    setBusy('');
  };
  const removeFile = (f: { id: string; name: string }) => ask(`Remove ${f.name}?`, 'It’s removed for everyone.', 'Remove', async () => {
    try { await api(`/api/tasks/${id}/files?file=${f.id}`, { method: 'DELETE' }); await pull(); }
    catch (e) { Alert.alert('Not removed', (e as Error).message); }
  });
  const toggleAssignee = (mid: string) => {
    const next = t.assigneeIds.includes(mid) ? t.assigneeIds.filter((x) => x !== mid) : [...t.assigneeIds, mid];
    void save({ assigneeIds: next }, 'people');
  };
  const copy = async () => {
    setBusy('copy');
    try { const n = await api<{ id: string }>(`/api/tasks/${id}`, { json: { action: 'duplicate' } }); tap('success'); void refresh(); router.push(`/task/${n.id}`); }
    catch (e) { Alert.alert('Not copied', (e as Error).message); }
    setBusy('');
  };
  const types = home?.lists?.taskTypes ?? [];
  const startEdit = () => setEdit({ title: t.title, projectId: t.projectId ?? '', typeId: t.typeId ?? '', startDate: t.startDate, repeatUnit: t.repeatUnit ?? null, repeatEvery: t.repeatEvery ?? 1, repeatUntil: t.repeatUntil ?? null });
  const remove = () => ask('Delete this task?', 'It and its notes are removed for everyone.', 'Delete', async () => {
    try { await api(`/api/tasks/${id}`, { method: 'DELETE' }); tap('warning'); void refresh(); router.back(); }
    catch (e) { Alert.alert('Not deleted', (e as Error).message); }
  });

  return (
    <>
      <Stack.Screen options={{
        title: '',
        headerRight: () => <Pressable onPress={startEdit} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit task" style={{ paddingHorizontal: 12 }}><Text v="small" tone="brand" style={{ fontWeight: '700' }}>Edit</Text></Pressable>,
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
              {!!elsewhere && !!me && t.assigneeIds.includes(me) && <Text v="caption" tone="ink3">Your timer is on “{elsewhere}”. Start moves it here.</Text>}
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

        {(!!t.startDate || !!t.repeatUnit || !!t.contactId || !!t.typeId) && (
          <Card pad={false}>
            {[
              !!t.startDate && <Row key="start" icon="today" title={dayLabel(t.startDate)} sub="Starts" onPress={startEdit} />,
              !!t.repeatUnit && <Row key="repeat" icon="repeat" title={repeatLabel(t)!} sub="Repeats" onPress={startEdit} />,
              !!t.typeId && types.some((x) => x.id === t.typeId) && <Row key="type" icon="folder" title={types.find((x) => x.id === t.typeId)!.name} sub="Type" onPress={startEdit} />,
              !!t.contactId && can('leads') && <Row key="lead" icon="person" title="Open the lead" sub="This task is about a lead" onPress={() => router.push(`/lead/${t.contactId}`)} />,
            ].filter(Boolean).map((row, i) => <View key={i}>{i > 0 && <Divider inset={64} />}{row}</View>)}
          </Card>
        )}

        <Section title="People">
          <ChipRow>
            {team.map((m) => <Chip key={m.id} label={m.id === me ? 'Me' : m.name} color={m.color} on={t.assigneeIds.includes(m.id)} onPress={() => toggleAssignee(m.id)} />)}
          </ChipRow>
        </Section>

        <Section title={`Files${t.files?.length ? ` · ${t.files.length}` : ''}`}>
          <Card style={{ gap: 12 }}>
            {t.files?.map((f) => (
              <View key={f.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name="folder" size={18} color={c.brand} />
                <Pressable style={{ flex: 1 }} disabled={!!busy} onPress={() => void openFile(f)} accessibilityRole="button" accessibilityLabel={`Open or share ${f.name}`}>
                  <Text v="small" numberOfLines={2} style={{ fontWeight: '600' }}>{f.name}</Text>
                  <Text v="caption" tone="ink3">{busy === f.id ? 'Opening…' : ago(f.createdAt)}</Text>
                </Pressable>
                {((!!me && f.uploadedBy === me) || can('tasks', 2)) && <Pressable hitSlop={10} onPress={() => removeFile(f)} accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`}><Icon name="close" size={16} color={c.ink3} /></Pressable>}
              </View>
            ))}
            <Button label="Attach a file" icon="folder" kind="secondary" size="sm" busy={busy === 'file'} onPress={() => void attach()} />
          </Card>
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
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button style={{ flex: 1 }} size="sm" label="Duplicate" icon="copy" kind="secondary" busy={busy === 'copy'} onPress={() => void copy()} />
          <Button style={{ flex: 1 }} size="sm" label="Delete" icon="trash" kind="danger" onPress={remove} />
        </View>
      </Screen>
      {edit && (
        <Sheet title="Edit task" close={() => setEdit(null)} footer={<Button label="Save" style={{ flex: 1 }} disabled={!edit.title.trim()} busy={busy === 'edit'}
          onPress={async () => { if (await save({ ...edit, projectId: edit.projectId || null, typeId: edit.typeId || null }, 'edit')) setEdit(null); }} />}>
          <Field label="Title" value={edit.title} onChangeText={(title) => setEdit({ ...edit, title })} multiline style={{ minHeight: 60 }} />
          <Select label="Project" value={edit.projectId} onChange={(projectId) => setEdit({ ...edit, projectId })} options={[{ id: '', name: 'No project' }, ...(projects ?? []).filter((p) => !p.archived || p.id === t.projectId).map((p) => ({ id: p.id, name: p.code ? `${p.code} · ${p.name}` : p.name }))]} />
          {!!types.length && <Select label="Type" value={edit.typeId} onChange={(typeId) => setEdit({ ...edit, typeId })} options={[{ id: '', name: 'No type' }, ...types]} />}
          <DayField label="Start date" value={edit.startDate} onChange={(startDate) => setEdit({ ...edit, startDate })} />
          <Repeat value={edit} onChange={(r) => setEdit({ ...edit, ...r })} />
        </Sheet>
      )}
    </>
  );
}
