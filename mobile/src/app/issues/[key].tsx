import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { ago, due } from '@/lib/format';
import type { Issue, IssueBoard } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Icon } from '@/ui/Icon';
import { Button, Card, Chip, ChipRow, Empty, ErrorNote, Loading, Pill, Screen, Segmented, Text, tap } from '@/ui/kit';
import { alpha, radius, useTheme } from '@/ui/theme';

type Ev = { id: string; byName: string; kind: string; body: string; createdAt: string };

export default function IssueBoardScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { c } = useTheme();
  const [show, setShow] = useState<'open' | 'completed' | 'all'>('open');
  const [status, setStatus] = useState<string | null>(null);
  const p = encodeURIComponent(key);
  const { data, setData, error, loading, refreshing, pull } = useApi<IssueBoard>(`/api/issues/board?p=${p}&show=${show}`);
  const [open, setOpen] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [busy, setBusy] = useState('');

  const act = async <T,>(action: string, id: string | null, data: Record<string, unknown> = {}) =>
    api<T>(`/api/issues/board?p=${p}`, { json: { action, id, data } });

  const add = async () => {
    setBusy('add');
    try { await act('add', null, { title: newTitle }); setNewTitle(''); tap('success'); await pull(); }
    catch (e) { Alert.alert('Not added', (e as Error).message); }
    setBusy('');
  };
  const update = async (i: Issue, patch: Record<string, unknown>) => {
    setBusy(i.id);
    try {
      const r = await act<{ issue: Partial<Issue> }>('update', i.id, patch);
      setData((d) => d && { ...d, issues: d.issues.map((x) => (x.id === i.id ? { ...x, ...patch, ...r.issue, can: x.can, assigneeName: x.assigneeName, events: x.events + 1 } : x)) });
      tap('success');
    } catch (e) { Alert.alert('Not saved', (e as Error).message); }
    setBusy('');
  };

  if (loading && !data) return <Loading />;
  if (!data) return <Screen><ErrorNote text={error ?? 'This project isn’t available.'} onRetry={pull} /></Screen>;
  const st = (id: string | null) => data.statuses.find((s) => s.id === id);
  const list = status ? data.issues.filter((i) => i.statusId === status) : data.issues;

  return (
    <>
      <Stack.Screen options={{ title: data.project.code ?? 'Issues' }} />
      <Screen onRefresh={pull} refreshing={refreshing}>
        <View style={{ gap: 4 }}>
          <Text v="title">{data.project.name}</Text>
          <Text v="small" tone="ink3">
            {[data.project.ownerName && `Owner: ${data.project.ownerName}`, `${data.total} issue${data.total === 1 ? '' : 's'}`, data.overdue ? `${data.overdue} overdue` : null, data.side === 'shared' ? 'Shared with you' : null].filter(Boolean).join(' · ')}
          </Text>
        </View>

        {data.can.add && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: radius.lg, paddingLeft: 14, paddingRight: 6, borderWidth: 1, borderColor: c.line }}>
            <Icon name="bug" size={16} color={c.ink3} />
            <TextInput value={newTitle} onChangeText={setNewTitle} onSubmitEditing={add} placeholder="Raise a new issue" placeholderTextColor={c.ink3} returnKeyType="send"
              style={{ flex: 1, height: 52, color: c.ink, fontSize: 16 }} />
            {!!newTitle.trim() && <Button label="Add" size="sm" busy={busy === 'add'} onPress={add} />}
          </View>
        )}

        <Segmented value={show} onChange={(v) => { setShow(v); setStatus(null); }} options={[['open', 'Open'], ['completed', 'Completed'], ['all', 'All']]} />
        <ChipRow>
          {data.statuses.filter((s) => data.counts[s.id]).map((s) => <Chip key={s.id} label={`${s.name} ${data.counts[s.id]}`} color={s.color} on={status === s.id} onPress={() => setStatus(status === s.id ? null : s.id)} />)}
        </ChipRow>

        {!list.length ? <Empty icon="bug" title={show === 'completed' ? 'Nothing completed yet' : 'No open issues'} body={data.can.add ? 'Raise one above when something needs fixing.' : undefined} /> : list.map((i) => (
          <IssueCard key={i.id} i={i} board={data} expanded={open === i.id} onToggle={() => setOpen(open === i.id ? null : i.id)} busy={busy === i.id}
            status={st(i.statusId)} onUpdate={(patch) => update(i, patch)} act={act} />
        ))}
      </Screen>
    </>
  );
}

function IssueCard({ i, board, expanded, onToggle, status, onUpdate, busy, act }: {
  i: Issue; board: IssueBoard; expanded: boolean; onToggle: () => void; busy: boolean; status?: IssueBoard['statuses'][number];
  onUpdate: (patch: Record<string, unknown>) => void; act: <T>(action: string, id: string | null, data?: Record<string, unknown>) => Promise<T>;
}) {
  const { c } = useTheme();
  const [remarks, setRemarks] = useState(i.teamRemarks ?? '');
  const [ownerRemarks, setOwnerRemarks] = useState(i.ownerRemarks ?? '');
  const [comment, setComment] = useState('');
  const [history, setHistory] = useState<Ev[] | null>(null);
  const [sending, setSending] = useState(false);
  const d = due(i.dueDate);
  const doneNow = !!status?.done;
  const canEdit = (f: string) => i.can.edit.includes(f);

  const loadHistory = async () => { try { setHistory((await act<{ events: Ev[] }>('events', i.id)).events); } catch { setHistory([]); } };
  const send = async () => {
    setSending(true);
    try { await act('comment', i.id, { body: comment }); setComment(''); tap('success'); await loadHistory(); }
    catch (e) { Alert.alert('Not sent', (e as Error).message); }
    setSending(false);
  };

  return (
    <Card style={{ gap: 10, borderLeftWidth: 4, borderLeftColor: status?.color ?? c.line }}>
      <Pressable onPress={() => { tap(); onToggle(); if (!expanded && !history) void loadHistory(); }} style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <Text v="strong" tone="ink3">#{i.n}</Text>
          <Text v="strong" style={[{ flex: 1 }, doneNow && { color: c.ink3, textDecorationLine: 'line-through' }]}>{i.title}</Text>
          <Icon name={expanded ? 'close' : 'chevron'} size={13} color={c.ink3} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {status && <Pill label={status.name} color={status.color} />}
          {i.assigneeName && <Text v="caption" tone="ink2">{i.assigneeName}</Text>}
          {d && <Text v="caption" tone={d.late && !doneNow ? 'danger' : 'ink3'}>Due {d.label}</Text>}
          {i.raisedByName && <Text v="caption" tone="ink3">Raised by {i.raisedByName}</Text>}
        </View>
        {!expanded && !!i.teamRemarks && <Text v="small" tone="ink2" numberOfLines={2}>{i.teamRemarks}</Text>}
      </Pressable>

      {expanded && (
        <View style={{ gap: 12 }}>
          {canEdit('statusId') && (
            <ChipRow>
              {board.statuses.filter((s) => !s.ownerOnly || i.can.final || s.id === i.statusId).map((s) => (
                <Chip key={s.id} label={s.name} color={s.color} on={s.id === i.statusId} onPress={() => s.id !== i.statusId && onUpdate({ statusId: s.id })} />
              ))}
            </ChipRow>
          )}
          {board.statuses.some((s) => s.ownerOnly) && !i.can.final && <Text v="caption" tone="ink3">Only the project owner can sign an issue off as finished.</Text>}

          {canEdit('assignee') && board.people.length > 0 && (
            <ChipRow>
              <Chip label="Unassigned" on={!i.assignee} onPress={() => i.assignee && onUpdate({ assignee: null })} />
              {board.people.map((pp) => <Chip key={pp.ref} label={pp.ref === board.me ? 'Me' : pp.name} on={i.assignee === pp.ref} onPress={() => i.assignee !== pp.ref && onUpdate({ assignee: pp.ref })} />)}
            </ChipRow>
          )}

          {(canEdit('ownerRemarks') || i.ownerRemarks) && (
            <Remark label="Owner remarks" value={ownerRemarks} onChange={setOwnerRemarks} editable={canEdit('ownerRemarks')} dirty={ownerRemarks !== (i.ownerRemarks ?? '')} busy={busy} onSave={() => onUpdate({ ownerRemarks })} />
          )}
          <Remark label={board.side === 'shared' ? 'Your remarks' : 'Team remarks'} value={remarks} onChange={setRemarks} editable={canEdit('teamRemarks')} dirty={remarks !== (i.teamRemarks ?? '')} busy={busy} onSave={() => onUpdate({ teamRemarks: remarks })} />

          <View style={{ gap: 8 }}>
            <Text v="caption" tone="ink2">Comments and history</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <TextInput value={comment} onChangeText={setComment} placeholder="Write a comment" placeholderTextColor={c.ink3} multiline
                style={{ flex: 1, minHeight: 44, color: c.ink, fontSize: 15, backgroundColor: c.surface2, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 }} />
              <Button label="Send" size="sm" disabled={!comment.trim()} busy={sending} onPress={send} />
            </View>
            {history?.map((e) => (
              <View key={e.id} style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 7, backgroundColor: e.kind === 'comment' ? c.brand : c.ink3 }} />
                <View style={{ flex: 1 }}>
                  <Text v="small" style={e.kind === 'comment' ? { fontWeight: '600' } : { color: c.ink2 }}>{e.body}</Text>
                  <Text v="caption" tone="ink3">{e.byName} · {ago(e.createdAt)}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}
    </Card>
  );
}

function Remark({ label, value, onChange, editable, dirty, busy, onSave }: { label: string; value: string; onChange: (v: string) => void; editable: boolean; dirty: boolean; busy: boolean; onSave: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text v="caption" tone="ink2">{label}</Text>
      {editable ? (
        <>
          <TextInput value={value} onChangeText={onChange} multiline placeholder="Add remarks" placeholderTextColor={c.ink3}
            style={{ minHeight: 60, color: c.ink, fontSize: 15, textAlignVertical: 'top', backgroundColor: alpha(c.brand, 0.05), borderRadius: radius.md, padding: 12 }} />
          {dirty && <Button label="Save remarks" size="sm" busy={busy} onPress={onSave} style={{ alignSelf: 'flex-end' }} />}
        </>
      ) : <Text v="small" selectable>{value || '—'}</Text>}
    </View>
  );
}
