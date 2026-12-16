import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { due } from '@/lib/format';
import type { Todo } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Icon } from '@/ui/Icon';
import { Card, Divider, Empty, ErrorNote, Loading, Screen, Segmented, Text, tap } from '@/ui/kit';
import { radius, useTheme } from '@/ui/theme';

/** A quick personal list: your own to-dos plus tasks assigned to you, ticked off in one tap. */
export default function TodoScreen() {
  const { c } = useTheme();
  const { data, setData, error, loading, refreshing, pull } = useApi<Todo[]>('/api/todos?who=me');
  const [show, setShow] = useState<'open' | 'done'>('open');
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);

  const rows = useMemo(() => (data ?? []).filter((r) => r.status === show).sort((a, b) => Number(b.critical) - Number(a.critical) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')), [data, show]);

  const add = async () => {
    const title = text.trim(); if (!title) return;
    setAdding(true);
    try { const r = await api<Todo>('/api/todos', { json: { title } }); setData((d) => [{ ...r, source: 'todo', memberIds: [], priority: 'normal', status: 'open' } as Todo, ...(d ?? [])]); setText(''); tap('success'); void pull(); }
    catch (e) { Alert.alert('Not added', (e as Error).message); }
    setAdding(false);
  };
  const toggle = async (r: Todo) => {
    const status = r.status === 'done' ? 'open' : 'done';
    tap(status === 'done' ? 'success' : 'light');
    setData((d) => d && d.map((x) => (x.id === r.id ? { ...x, status } : x)));
    try { await api(`/api/todos/${r.id}${r.source === 'task' ? '?source=task' : ''}`, { method: 'PATCH', json: { status } }); }
    catch (e) { setData((d) => d && d.map((x) => (x.id === r.id ? r : x))); Alert.alert('Not saved', (e as Error).message); }
  };
  const remove = (r: Todo) => Alert.alert('Delete this to-do?', r.title, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { setData((d) => d && d.filter((x) => x.id !== r.id)); await api(`/api/todos/${r.id}`, { method: 'DELETE' }).catch(() => pull()); } },
  ]);

  if (loading && !data) return <Loading />;
  return (
    <Screen onRefresh={pull} refreshing={refreshing}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderRadius: radius.lg, paddingLeft: 14, paddingRight: 6, borderWidth: 1, borderColor: c.line }}>
        <Icon name="add" size={18} color={c.ink3} />
        <TextInput value={text} onChangeText={setText} onSubmitEditing={add} returnKeyType="done" placeholder="Add a to-do and press enter" placeholderTextColor={c.ink3}
          style={{ flex: 1, height: 52, color: c.ink, fontSize: 16 }} />
        {!!text.trim() && (
          <Pressable onPress={add} disabled={adding} accessibilityLabel="Add to-do" style={{ backgroundColor: c.brand, borderRadius: 20, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="send" size={16} color={c.onBrand} />
          </Pressable>
        )}
      </View>
      <Segmented value={show} onChange={setShow} options={[['open', `To do${data ? ` · ${data.filter((r) => r.status === 'open').length}` : ''}`], ['done', 'Done']]} />
      {!!error && <ErrorNote text={error} onRetry={pull} />}
      {!rows.length ? <Empty icon="list" title={show === 'open' ? 'Nothing left to do' : 'Nothing ticked off yet'} body={show === 'open' ? 'Type above to add something quick.' : undefined} /> : (
        <Card pad={false}>
          {rows.map((r, i) => {
            const d = due(r.dueDate), done = r.status === 'done';
            return (
              <View key={`${r.source}-${r.id}`}>
                {i > 0 && <Divider inset={54} />}
                <Pressable onPress={() => r.source === 'task' ? router.push(`/task/${r.id}`) : undefined} onLongPress={() => r.source === 'todo' && remove(r)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
                  <Pressable onPress={() => toggle(r)} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: done }}>
                    <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: done ? 0 : 2, borderColor: r.critical ? c.danger : c.ink3, backgroundColor: done ? c.ok : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {done && <Icon name="done" size={14} color="#fff" />}
                    </View>
                  </Pressable>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text v="body" style={done ? { color: c.ink3, textDecorationLine: 'line-through' } : undefined}>{r.title}</Text>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      {r.source === 'task' && <Text v="caption" tone="brand">Task</Text>}
                      {r.critical && !done && <Text v="caption" tone="danger">Critical</Text>}
                      {d && <Text v="caption" tone={d.late && !done ? 'danger' : 'ink3'}>{d.label}</Text>}
                      {!!r.remarks && <Text v="caption" tone="ink3" numberOfLines={1} style={{ flexShrink: 1 }}>{r.remarks}</Text>}
                    </View>
                  </View>
                  {r.source === 'task' && <Icon name="chevron" size={13} color={c.ink3} />}
                </Pressable>
              </View>
            );
          })}
        </Card>
      )}
      {show === 'open' && rows.some((r) => r.source === 'todo') && <Text v="caption" tone="ink3" style={{ textAlign: 'center' }}>Press and hold a to-do to delete it.</Text>}
    </Screen>
  );
}
