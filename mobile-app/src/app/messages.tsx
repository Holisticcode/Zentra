import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, AppState, Pressable, View } from 'react-native';
import { api } from '@/lib/api';
import { channelName, other, type Channel, type Channels, type Person } from '@/lib/chat';
import { dayLabel, dbTime, time, today, ymd } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { Allowed } from '@/ui/Allowed';
import { Editor, type Form } from '@/ui/Editor';
import { Icon } from '@/ui/Icon';
import { Avatar, Badge, Card, Divider, Empty, ErrorNote, Field, Loading, Screen, Section, Text, tap } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

export default function Messages() {
  return <Allowed perm="messages"><Page /></Allowed>;
}
const go = (id: string, title: string) => router.push({ pathname: '/chat/[id]', params: { id, title } });

function Page() {
  const { c } = useTheme();
  const { home } = useSession();
  const me = home?.me.id;
  const { data, error, loading, refreshing, pull, reload } = useApi<Channels>('/api/messages/channels');
  const [term, setTerm] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  useFocusEffect(useCallback(() => {
    const t = setInterval(() => { if (AppState.currentState === 'active') void reload(); }, 8000);
    return () => clearInterval(t);
  }, [reload]));

  const match = (s: string) => s.toLowerCase().includes(term.trim().toLowerCase());
  const channels = (data?.channels ?? []).filter((ch) => match(channelName(ch, data!, home)));
  const talking = new Set((data?.channels ?? []).filter((ch) => ch.kind === 'direct').map((ch) => other(ch, me)));
  const people = (data?.people ?? []).filter((p) => p.id !== me && !talking.has(p.id) && match(p.name));
  const message = (p: Person) => void api<{ id: string }>('/api/messages/channels', { json: { memberId: p.id } }).then((r) => go(r.id, p.name), (e: Error) => Alert.alert('Couldn’t open the conversation', e.message));
  const newGroup = () => setForm({
    title: 'New group', fields: 'name:name memberIds:many', labels: { name: 'Group name', memberIds: 'People' }, values: { kind: 'group', name: '', memberIds: [] },
    choices: { memberIds: (data?.people ?? []).filter((p) => p.id !== me) }, path: '/api/messages/channels', label: 'Create group', after: (r) => go(r.id, r.name),
  });

  return (
    <>
      <Stack.Screen options={{ title: 'Messages', headerRight: () => <Pressable onPress={newGroup} hitSlop={10} accessibilityRole="button" style={{ paddingHorizontal: 12 }}><Text v="small" tone="brand" style={{ fontWeight: '700' }}>New group</Text></Pressable> }} />
      <Screen onRefresh={() => void pull()} refreshing={refreshing}>
        <Field label="Search people and groups" value={term} onChangeText={setTerm} autoCorrect={false} />
        {!!error && <ErrorNote text={error} onRetry={reload} />}
        {loading && !data && <Loading />}
        {channels.length > 0 && (
          <Card pad={false} style={{ overflow: 'hidden' }}>
            {channels.map((ch, i) => <View key={ch.id}>{i > 0 && <Divider inset={72} />}<Conversation ch={ch} list={data!} /></View>)}
          </Card>
        )}
        {people.length > 0 && (
          <Section title="Start a conversation">
            <Card pad={false} style={{ overflow: 'hidden' }}>
              {people.map((p, i) => (
                <View key={p.id}>
                  {i > 0 && <Divider inset={72} />}
                  <Pressable onPress={() => { tap(); message(p); }} accessibilityRole="button" accessibilityLabel={`Message ${p.name}`} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
                    <Face name={p.name} color={p.color} presence={p.presence} />
                    <View style={{ flex: 1 }}><Text v="strong" numberOfLines={1}>{p.name}</Text><Text v="small" tone="ink3">{p.designation ?? (p.presence === 'online' ? 'Online' : p.presence === 'away' ? 'Away' : 'Offline')}</Text></View>
                    <Icon name="chat" size={18} color={c.brand} />
                  </Pressable>
                </View>
              ))}
            </Card>
          </Section>
        )}
        {data && !channels.length && !people.length && <Empty icon="chat" title={term ? 'No one matches' : 'No conversations yet'} />}
      </Screen>
      {form && <Editor form={form} close={() => setForm(null)} refresh={() => void reload()} />}
    </>
  );
}

function Face({ name, color, presence }: { name: string; color?: string; presence?: Person['presence'] }) {
  const { c } = useTheme();
  return (
    <View>
      <Avatar name={name} color={color} size={46} />
      {presence && presence !== 'offline' && <View accessibilityLabel={presence === 'online' ? 'Online' : 'Away'} style={{ position: 'absolute', right: 0, bottom: 0, width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: c.surface, backgroundColor: presence === 'online' ? c.ok : c.warn }} />}
    </View>
  );
}

function Conversation({ ch, list }: { ch: Channel; list: Channels }) {
  const { c } = useTheme();
  const { home } = useSession();
  const name = channelName(ch, list, home), person = ch.kind === 'direct' ? list.people.find((p) => p.id === other(ch, home?.me.id)) : undefined;
  const last = ch.last, mine = last?.member_id === home?.me.id;
  const from = !last ? '' : mine ? 'You: ' : ch.kind === 'direct' ? '' : `${home?.team.find((m) => m.id === last.member_id)?.name.split(' ')[0] ?? 'Someone'}: `;
  const at = last && dbTime(last.created_at);
  return (
    <Pressable onPress={() => { tap(); go(ch.id, name); }} accessibilityRole="button" accessibilityLabel={`${name}${ch.unread ? `, ${ch.unread} unread` : ''}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
      {ch.kind === 'direct' ? <Face name={name} color={person?.color} presence={person?.presence} />
        : <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="group" size={20} color={c.brand} /></View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Text v="strong" numberOfLines={1} style={{ flex: 1 }}>{name}</Text>
          {at && <Text v="caption" tone={ch.unread ? 'brand' : 'ink3'}>{ymd(at) === today() ? time(at) : dayLabel(at)}</Text>}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Text v="small" tone={ch.unread ? 'ink' : 'ink3'} numberOfLines={1} style={{ flex: 1, fontWeight: ch.unread ? '600' : '400' }}>{last ? from + (last.body || last.attachment?.name || '') : ch.kind === 'general' ? 'Everyone in the company' : 'No messages yet'}</Text>
          {ch.mentioned > 0 && <Text v="strong" tone="danger">@</Text>}
          <Badge n={ch.unread} />
        </View>
      </View>
    </Pressable>
  );
}
