import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, KeyboardAvoidingView, Linking, Pressable, Text as RNText, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { ask } from '@/lib/ask';
import { channelName, other, type Channels, type Message, type Read } from '@/lib/chat';
import { shareFile, upload } from '@/lib/files';
import { ago, dayLabel, time, ymd } from '@/lib/format';
import { usePresence } from '@/lib/presence';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { Allowed } from '@/ui/Allowed';
import { Editor, type Form } from '@/ui/Editor';
import { Icon } from '@/ui/Icon';
import { Avatar, Button, Empty, ErrorNote, Loading, Text, tap } from '@/ui/kit';
import { Sheet } from '@/ui/Sheet';
import { radius, space, useTheme } from '@/ui/theme';

export default function Chat() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  return <Allowed perm="messages"><Page key={id} id={id} title={title ?? ''} /></Allowed>;
}

/** Adds new messages to what's shown. The server can repeat the last one, so each id is kept once. */
function merge(old: Message[] | null, more: Message[]) {
  if (old && !more.some((m) => !old.some((o) => o.id === m.id))) return old;
  const all = new Map((old ?? []).map((m) => [m.id, m]));
  for (const m of more) all.set(m.id, m);
  return [...all.values()].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
}

function Page({ id, title }: { id: string; title: string }) {
  const { c } = useTheme();
  const { home } = useSession();
  const { refresh: refreshUnread } = usePresence();
  const insets = useSafeAreaInsets();
  const header = useHeaderHeight();
  const me = home?.me.id ?? null;
  const path = `/api/messages/channels/${encodeURIComponent(id)}`;
  const { data: list, reload: reloadList } = useApi<Channels>('/api/messages/channels');
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [reads, setReads] = useState<Read[]>([]);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [caret, setCaret] = useState(0);
  const [sending, setSending] = useState('');
  const [info, setInfo] = useState(false);
  const [form, setForm] = useState<Form | null>(null);

  // New messages are asked for every 3 seconds, only while this conversation is on screen.
  useFocusEffect(useCallback(() => {
    let stop = false, busy = false, last = '';
    const load = async () => {
      if (busy || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      busy = true;
      try {
        const r = await api<{ messages: Message[]; reads: Read[] }>(path + (last ? `?after=${encodeURIComponent(last)}` : ''));
        if (stop) return;
        if (!last || r.messages.some((m) => m.memberId !== me)) refreshUnread();
        last = r.messages[r.messages.length - 1]?.createdAt ?? last;
        setMessages((m) => merge(m, r.messages)); setReads(r.reads); setError('');
      } catch (e) { if (!stop) setError((e as Error).message); }
      finally { busy = false; }
    };
    void load();
    const t = setInterval(() => void load(), 3000);
    return () => { stop = true; clearInterval(t); };
  }, [path, me, refreshUnread]));

  const ch = list?.channels.find((x) => x.id === id);
  const name = ch && list ? channelName(ch, list, home) : title;
  const person = (pid: string | null | undefined) => list?.people.find((p) => p.id === pid) ?? home?.team.find((m) => m.id === pid);
  const members = useMemo(() => (list?.people ?? []).filter((p) => ch?.memberIds.includes(p.id)), [list, ch]);
  const friend = ch?.kind === 'direct' ? list?.people.find((p) => p.id === other(ch, me)) : undefined;
  const sub = friend ? (friend.presence === 'online' ? 'Online' : friend.presence === 'away' ? 'Away' : friend.lastSeenAt ? `Last seen ${ago(friend.lastSeenAt)}` : 'Offline') : ch && ch.kind !== 'direct' ? `${ch.memberIds.length} people` : '';

  const typed = body.slice(0, caret).match(/(?:^|\s)@([^\s@]{0,30})$/);
  const suggestions = typed ? members.filter((p) => p.id !== me && p.name.toLowerCase().includes(typed[1].toLowerCase())).slice(0, 5) : [];
  const choose = (n: string) => { const at = caret - typed![1].length - 1; const next = `${body.slice(0, at)}@${n} `; setBody(next + body.slice(caret)); setCaret(next.length); };
  // The cursor sits where the old and new text start to match again. Phones don't all report it in time.
  const type = (next: string) => {
    let same = 0;
    while (same < Math.min(body.length, next.length) && body[body.length - 1 - same] === next[next.length - 1 - same]) same++;
    setBody(next); setCaret(next.length - same);
  };
  const mentioned = () => members.filter((p) => p.id !== me && body.includes(`@${p.name}`)).map((p) => p.id);

  const send = async () => {
    const text = body.trim();
    if (!text || sending) return;
    setSending('Sending…'); setBody(''); setCaret(0);
    try { const m = await api<Message>(path, { json: { body: text, mentions: mentioned() } }); tap(); setMessages((x) => merge(x, [m])); }
    catch (e) { setBody((b) => b || text); Alert.alert('Not sent', (e as Error).message); } // keep what was written
    setSending('');
  };
  const attach = async () => {
    if (sending) return;
    const text = body.trim();
    try {
      const m = await upload<Message>(path, { body: text, mentions: JSON.stringify(mentioned()) }, (file) => setSending(`Sending ${file}…`));
      if (m) { setMessages((x) => merge(x, [m])); setBody((b) => (b.trim() === text ? '' : b)); }
    } catch (e) { Alert.alert('Not sent', (e as Error).message); }
    setSending('');
  };
  const editGroup = () => {
    const before = ch!.memberIds.filter((x) => x !== me);
    setInfo(false);
    setTimeout(() => setForm({
      title: 'Edit group', fields: 'name:name memberIds:many', labels: { name: 'Group name', memberIds: 'People' }, values: { name: ch!.name, memberIds: before }, choices: { memberIds: (list?.people ?? []).filter((p) => p.id !== me) },
      submit: (v) => api(path, { method: 'PATCH', json: { name: v.name, add: v.memberIds.filter((x: string) => !before.includes(x)), remove: before.filter((x) => !v.memberIds.includes(x)) } }),
    }), 450);
  };
  const leave = () => ask(`Leave ${name}?`, 'You’ll stop getting its messages. Someone in the group can add you back.', 'Leave', async () => {
    try { await api(path, { method: 'DELETE' }); setInfo(false); refreshUnread(); if (router.canGoBack()) router.back(); else router.replace('/messages'); } catch (e) { Alert.alert('Not changed', (e as Error).message); }
  });

  const newest = useMemo(() => [...(messages ?? [])].reverse(), [messages]);
  const seen = (m: Message) => reads.filter((r) => r.memberId !== me && +new Date(r.lastReadAt) >= +new Date(m.createdAt)).length;

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={header} style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{
        headerTitle: () => <View><Text v="strong" numberOfLines={1}>{name}</Text>{!!sub && <Text v="caption" tone={friend?.presence === 'online' ? 'ok' : 'ink3'}>{sub}</Text>}</View>,
        headerRight: ch && ch.kind !== 'direct' ? () => <Pressable onPress={() => setInfo(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="People in this conversation" style={{ paddingHorizontal: 12 }}><Icon name="group" size={22} color={c.brand} /></Pressable> : undefined,
      }} />
      {!!error && <View style={{ padding: space.sm }}><ErrorNote text={error} /></View>}
      {!messages ? (error ? <View style={{ flex: 1 }} /> : <Loading />) : !messages.length ? <View style={{ flex: 1, justifyContent: 'center' }}><Empty icon="chat" title="No messages yet" body="Say hello. Type @ to mention someone." /></View> : (
        <FlatList inverted data={newest} keyExtractor={(m) => m.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.md, gap: 4 }}
          renderItem={({ item: m, index }) => {
            const prev = newest[index + 1], newDay = !prev || ymd(new Date(prev.createdAt)) !== ymd(new Date(m.createdAt));
            const mine = m.memberId === me, who = person(m.memberId), first = newDay || prev.memberId !== m.memberId, n = mine ? seen(m) : 0;
            return (
              <View>
                {newDay && <Text v="caption" tone="ink3" style={{ textAlign: 'center', marginVertical: 14 }}>{dayLabel(m.createdAt)}</Text>}
                <View style={{ flexDirection: 'row', gap: 8, justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: first ? 8 : 0 }}>
                  {!mine && ch?.kind !== 'direct' && (first ? <Avatar name={who?.name ?? '?'} color={who?.color} size={30} /> : <View style={{ width: 30 }} />)}
                  <View style={{ maxWidth: '80%', borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8, gap: 3, backgroundColor: mine ? c.brand : c.surface }}>
                    {!mine && first && ch?.kind !== 'direct' && <Text v="caption" tone="ink2" style={{ fontWeight: '700' }}>{who?.name ?? 'Former team member'}</Text>}
                    {!!m.attachment && (
                      <Pressable accessibilityRole="button" accessibilityLabel={`Open or share ${m.attachment.name}`} onPress={() => { tap(); void shareFile(`/api/messages/files/${m.attachment!.id}`, m.attachment!.name).catch((e: Error) => Alert.alert('Couldn’t open the file', e.message)); }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
                        <Icon name="attach" size={18} color={mine ? c.onBrand : c.brand} />
                        <RNText numberOfLines={2} style={{ flexShrink: 1, fontSize: 15, fontWeight: '600', textDecorationLine: 'underline', color: mine ? c.onBrand : c.ink }}>{m.attachment.name}</RNText>
                      </Pressable>
                    )}
                    {!!m.body && <Body text={m.body} color={mine ? c.onBrand : c.ink} names={m.mentions.map((x) => person(x)?.name ?? '').filter(Boolean)} />}
                    <RNText style={{ fontSize: 11, alignSelf: 'flex-end', opacity: 0.8, color: mine ? c.onBrand : c.ink3 }}>{time(m.createdAt)}{mine ? (n ? (ch?.kind === 'direct' ? ' · Seen' : ` · Seen by ${n}`) : ' · Sent') : ''}</RNText>
                  </View>
                </View>
              </View>
            );
          }} />
      )}

      {suggestions.length > 0 && (
        <View style={{ backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line }}>
          {suggestions.map((p) => (
            <Pressable key={p.id} onPress={() => choose(p.name)} accessibilityRole="button" accessibilityLabel={`Mention ${p.name}`} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
              <Avatar name={p.name} color={p.color} size={28} /><Text>{p.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {!!sending && <Text v="caption" tone="ink3" numberOfLines={1} style={{ paddingHorizontal: 16, paddingTop: 6 }}>{sending}</Text>}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 10, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), backgroundColor: c.bg }}>
        <Pressable onPress={() => void attach()} disabled={!!sending} hitSlop={6} accessibilityRole="button" accessibilityLabel="Attach a file" style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="attach" size={22} color={c.brand} /></Pressable>
        <TextInput value={body} onChangeText={type} onSelectionChange={(e) => setCaret(e.nativeEvent.selection.start)} multiline maxLength={5000} placeholder="Message" placeholderTextColor={c.ink3} accessibilityLabel="Message"
          style={{ flex: 1, minHeight: 44, maxHeight: 130, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, fontSize: 16, color: c.ink }} />
        <Pressable onPress={() => void send()} disabled={!body.trim() || !!sending} accessibilityRole="button" accessibilityLabel="Send" style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.brand, opacity: body.trim() && !sending ? 1 : 0.45 }}>
          {sending ? <ActivityIndicator color={c.onBrand} /> : <Icon name="send" size={19} color={c.onBrand} />}
        </Pressable>
      </View>

      {info && ch && (
        <Sheet title={name} close={() => setInfo(false)} footer={ch.kind === 'group' ? <>
          {ch.isAdmin && <Button label="Edit group" kind="secondary" style={{ flex: 1 }} onPress={editGroup} />}
          <Button label="Leave" kind="danger" style={{ flex: 1 }} onPress={leave} />
        </> : undefined}>
          {members.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={p.name} color={p.color} size={36} />
              <View style={{ flex: 1 }}><Text v="strong">{p.name}{p.id === me ? ' (you)' : ''}</Text><Text v="caption" tone={p.presence === 'online' ? 'ok' : 'ink3'}>{p.presence === 'online' ? 'Online' : p.presence === 'away' ? 'Away' : p.lastSeenAt ? `Last seen ${ago(p.lastSeenAt)}` : 'Offline'}</Text></View>
            </View>
          ))}
        </Sheet>
      )}
      {form && <Editor form={form} close={() => setForm(null)} refresh={() => void reloadList()} />}
    </KeyboardAvoidingView>
  );
}

/** The message, with web links that open and mentioned names in bold. */
function Body({ text, color, names }: { text: string; color: string; names: string[] }) {
  const found = names.map((n) => `@${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const parts = text.split(new RegExp(`(${['https?://[^\\s]+', ...found].join('|')})`, 'g'));
  return (
    <RNText selectable style={{ fontSize: 16, lineHeight: 21, color }}>
      {parts.map((p, i) => (i % 2 === 0 ? p : p.startsWith('http')
        ? <RNText key={i} accessibilityRole="link" style={{ textDecorationLine: 'underline' }} onPress={() => void Linking.openURL(p.replace(/[.,;:!?)]+$/, '')).catch(() => Alert.alert('Couldn’t open the link'))}>{p}</RNText>
        : <RNText key={i} style={{ fontWeight: '700' }}>{p}</RNText>))}
    </RNText>
  );
}
