import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { ago, dayLabel, dialable, followUp, whatsapp } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { Lead } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useDraft } from '@/lib/drafts';
import { WhenPick } from '@/ui/DatePick';
import { Icon } from '@/ui/Icon';
import { Action, Avatar, Button, Card, Chip, ChipRow, Divider, ErrorNote, Loading, Pill, Screen, Section, Text, tap } from '@/ui/kit';
import { alpha, radius, space, useTheme } from '@/ui/theme';

export default function LeadDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { home } = useSession();
  const { data: l, setData, error, loading, refreshing, pull } = useApi<Lead>(`/api/contacts/${id}`);
  const [editFU, setEditFU] = useState(false);
  const [fu, setFu] = useState<string | null>(null);
  const [note, setNote, clearNote] = useDraft(id && `lead-note:${id}`); // kept if they leave before adding it
  const [busy, setBusy] = useState('');

  if (loading && !l) return <Loading />;
  if (!l) return <Screen><ErrorNote text={error ?? 'This lead no longer exists.'} onRetry={pull} /></Screen>;
  const stages = home?.stages ?? [];
  const color = stages.find((s) => s.key === l.stage)?.color ?? c.ink3;
  const f = followUp(l.nextFollowUp);
  const closed = stages.find((s) => s.key === l.stage)?.closed;

  const patch = async (body: Record<string, unknown>, label: string) => {
    setBusy(label);
    try { setData(await api<Lead>(`/api/contacts/${id}`, { method: 'PATCH', json: body })); tap('success'); }
    catch (e) { Alert.alert('Not saved', (e as Error).message); }
    setBusy('');
  };
  const addNote = async () => {
    if (!note.trim()) return;
    setBusy('note');
    try { await api(`/api/contacts/${id}/notes`, { json: { body: note } }); clearNote(); tap('success'); await pull(); }
    catch (e) { Alert.alert('Not saved', (e as Error).message); }
    setBusy('');
  };
  const open = (url: string) => Linking.openURL(url).catch(() => Alert.alert('Couldn’t open', 'No app on this phone can open that.'));
  const details: [string, string | null | undefined][] = [
    ['Phone', l.phone], ['Email', l.email], ['Course', l.course], ['Wants to start', l.whenToStart], ['Best time to call', l.bestTimeToCall],
    ['Campus', l.campus], ['Location', l.location], ['Came from', [l.source, l.enquirySource].filter(Boolean).join(' · ')], ['Campaign', l.adCampaign],
    ['Owner', l.owner?.name ?? 'Unassigned'], ['Calls made', String(l.callAttempts)], ['Added', dayLabel(l.createdAt)],
  ];

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen onRefresh={pull} refreshing={refreshing}>
        {/* Who */}
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Avatar name={l.fullName} color={color} size={76} />
          <Text v="title" style={{ textAlign: 'center' }} selectable>{l.fullName}</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Pill label={l.stage} color={color} />
            {l.outcomeReason && l.outcomeReason !== l.stage && <Text v="caption" tone="ink3">{l.outcomeReason}</Text>}
          </View>
        </View>

        {/* One-tap contact */}
        <Card style={{ flexDirection: 'row', paddingVertical: 14 }}>
          <Action icon="call" label="Call" color={c.ok} disabled={!l.phone} onPress={() => open(`tel:${dialable(l.phone!)}`)} />
          <Action icon="chat" label="WhatsApp" color="#25D366" disabled={!l.phone} onPress={() => open(`https://wa.me/${whatsapp(l.phone!, home?.company.country)}`)} />
          <Action icon="sms" label="SMS" color={c.info} disabled={!l.phone} onPress={() => open(`sms:${dialable(l.phone!)}`)} />
          <Action icon="mail" label="Email" color={c.warn} disabled={!l.email} onPress={() => open(`mailto:${l.email}`)} />
        </Card>
        <Button label="Log a call" icon="call" kind="secondary" onPress={() => router.push({ pathname: '/lead/call', params: { id, name: l.fullName } })} />

        {/* Follow-up */}
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: alpha(f?.late ? c.danger : c.warn, 0.14), alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="alarm" size={19} color={f?.late ? c.danger : c.warn} />
            </View>
            <View style={{ flex: 1 }}>
              <Text v="caption" tone="ink3">Next follow-up</Text>
              <Text v="strong" tone={f?.late ? 'danger' : 'ink'}>{f ? f.label : closed ? 'Not needed (closed)' : 'Not set'}</Text>
            </View>
            <Pressable onPress={() => { setFu(l.nextFollowUp); setEditFU((e) => !e); }} hitSlop={8}><Text v="small" tone="brand" style={{ fontWeight: '700' }}>{editFU ? 'Cancel' : f ? 'Change' : 'Set'}</Text></Pressable>
          </View>
          {editFU && (
            <View style={{ gap: 12 }}>
              <WhenPick value={fu} onChange={setFu} />
              <Button label={fu ? `Save · ${followUp(fu)!.label}` : 'Clear follow-up'} busy={busy === 'fu'} onPress={async () => { await patch({ nextFollowUp: fu }, 'fu'); setEditFU(false); }} />
            </View>
          )}
        </Card>

        {/* Stage */}
        <Section title="Stage">
          <ChipRow>{stages.map((s) => <Chip key={s.key} label={s.key} color={s.color} on={l.stage === s.key} onPress={() => l.stage !== s.key && patch({ stage: s.key }, 'stage')} />)}</ChipRow>
        </Section>

        {/* Notes */}
        <Section title="Notes">
          <Card style={{ gap: 10 }}>
            <TextInput value={note} onChangeText={setNote} placeholder="Add a note: what they said, what’s next…" placeholderTextColor={c.ink3} multiline
              style={{ minHeight: 70, color: c.ink, fontSize: 16, textAlignVertical: 'top', backgroundColor: c.surface2, borderRadius: radius.md, padding: 12 }} />
            <Button label="Add note" icon="send" size="sm" disabled={!note.trim()} busy={busy === 'note'} onPress={addNote} style={{ alignSelf: 'flex-end' }} />
            {(l.notes ?? []).map((n) => (
              <View key={n.id} style={{ gap: 2, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.line }}>
                <Text v="caption" tone="ink3">{n.author} · {ago(n.createdAt)}</Text>
                <Text v="body" selectable>{n.body}</Text>
              </View>
            ))}
          </Card>
        </Section>

        {/* Details */}
        <Section title="Details">
          <Card pad={false}>
            {details.filter(([, v]) => v).map(([k, v], i) => (
              <View key={k}>
                {i > 0 && <Divider inset={space.lg} />}
                <View style={{ flexDirection: 'row', paddingHorizontal: space.lg, paddingVertical: 12, gap: 12 }}>
                  <Text v="small" tone="ink3" style={{ width: 118 }}>{k}</Text>
                  <Text v="small" style={{ flex: 1 }} selectable>{v}</Text>
                </View>
              </View>
            ))}
          </Card>
          {l.description ? <Card><Text v="small" tone="ink2" selectable>{l.description}</Text></Card> : null}
        </Section>

        {/* History */}
        {!!l.activities?.length && (
          <Section title="History">
            <Card style={{ gap: 14 }}>
              {l.activities.slice(0, 25).map((a) => (
                <View key={a.id} style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: a.type === 'call' ? c.ok : a.type === 'stage' ? color : c.ink3, marginTop: 7 }} />
                  <View style={{ flex: 1 }}>
                    <Text v="small" style={{ fontWeight: '600' }}>{a.title}</Text>
                    {!!a.detail && <Text v="small" tone="ink2" numberOfLines={3}>{a.detail}</Text>}
                    <Text v="caption" tone="ink3">{a.actor} · {ago(a.createdAt)}</Text>
                  </View>
                </View>
              ))}
            </Card>
          </Section>
        )}
      </Screen>
    </>
  );
}
