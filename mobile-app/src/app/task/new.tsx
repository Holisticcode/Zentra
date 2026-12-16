import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api } from '@/lib/api';
import { PRIORITY } from '@/lib/labels';
import { useSession } from '@/lib/session';
import type { Project } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { today } from '@/lib/format';
import { DatePick } from '@/ui/DatePick';
import { DayField } from '@/ui/DateFields';
import { Button, Chip, ChipRow, ErrorNote, Field, Pill, Screen, Text, tap } from '@/ui/kit';
import { Repeat, type RepeatValue } from '@/ui/Repeat';
import { useTheme } from '@/ui/theme';

export default function NewTask() {
  const params = useLocalSearchParams<{ due?: string; lead?: string; name?: string }>();
  const { c } = useTheme();
  const { home, can, refresh } = useSession();
  const { data: projects } = useApi<Project[]>('/api/projects');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<string | null>(/^\d{4}-\d{2}-\d{2}$/.test(params.due ?? '') ? (params.due as string) : today());
  const [priority, setPriority] = useState('normal');
  const [people, setPeople] = useState<string[]>(home?.me.id ? [home.me.id] : []);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [pinned, setPinned] = useState('');
  const [start, setStart] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<RepeatValue>({ repeatUnit: null, repeatEvery: 1, repeatUntil: null });
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canPin = can('task_notes', 2);
  const live = (projects ?? []).filter((p) => !p.archived);

  const save = async () => {
    setBusy(true); setError('');
    try {
      const t = await api<{ id: string }>('/api/tasks', { json: { title, dueDate: due, priority, assigneeIds: people, projectId, startDate: start, ...(repeat.repeatUnit ? repeat : {}), contactId: params.lead || null, ...(canPin && pinned.trim() ? { description: pinned } : {}) } });
      tap('success'); void refresh();
      router.replace(`/task/${t.id}`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const toggle = (id: string) => setPeople((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <Screen>
      {!!params.lead && <Pill label={`For ${params.name || 'this lead'}`} color={c.brand} />}
      <Field label="What needs doing?" value={title} onChangeText={setTitle} placeholder="e.g. Send course brochure to Priya" autoFocus multiline style={{ minHeight: 60 }} />
      <DatePick label="Due" value={due} onChange={setDue} />
      <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>Priority</Text>
      <ChipRow>{Object.entries(PRIORITY).map(([k, p]) => <Chip key={k} label={p.label} color={p.color} on={priority === k} onPress={() => setPriority(k)} />)}</ChipRow>
      <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>Who’s doing it</Text>
      <ChipRow>{(home?.team ?? []).map((m) => <Chip key={m.id} label={m.id === home?.me.id ? 'Me' : m.name} color={m.color} on={people.includes(m.id)} onPress={() => toggle(m.id)} />)}</ChipRow>
      {live.length > 0 && (
        <>
          <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>Project</Text>
          <ChipRow>
            <Chip label="None" on={!projectId} onPress={() => setProjectId(null)} />
            {live.map((p) => <Chip key={p.id} label={p.code ? `${p.code} · ${p.name}` : p.name} color={p.color} on={projectId === p.id} onPress={() => setProjectId(p.id)} />)}
          </ChipRow>
        </>
      )}
      {more ? <><DayField label="Start date" value={start} onChange={setStart} /><Repeat value={repeat} onChange={setRepeat} /></> : <Button label="Start date and repeat" icon="repeat" kind="secondary" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => setMore(true)} />}
      {canPin && <Field label="Pinned notes (optional)" value={pinned} onChangeText={setPinned} multiline placeholder="Instructions everyone on the task should see" />}
      {!!error && <ErrorNote text={error} />}
      <Button label="Add task" icon="check" busy={busy} disabled={!title.trim()} onPress={save} />
    </Screen>
  );
}
