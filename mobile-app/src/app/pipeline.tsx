import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { confirmStage } from '@/lib/ask';
import { followUp } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { Allowed } from '@/ui/Allowed';
import { Board } from '@/ui/Board';
import { Icon } from '@/ui/Icon';
import { Avatar, Button, Chip, ErrorNote, Loading, Text, tap } from '@/ui/kit';
import { Select } from '@/ui/Select';
import { ChoiceSheet, Group, Sheet } from '@/ui/Sheet';
import { radius, space, useTheme } from '@/ui/theme';

type Item = {
  id: string; fullName: string; phone: string | null; stage: string; nextFollowUp: string | null; callAttempts: number;
  source: string; course: string | null; outcomeReason: string | null; owner: { name: string; color: string } | null;
};

export default function Pipeline() {
  return <Allowed perm="pipeline"><Page /></Allowed>;
}

function Page() {
  const { c } = useTheme();
  const { home, refresh } = useSession();
  const [term, setTerm] = useState('');
  const [q, setQ] = useState('');
  const [owner, setOwner] = useState('');
  const [sources, setSources] = useState<string[]>([]);
  const [filtering, setFiltering] = useState(false);
  const [moving, setMoving] = useState<Item | null>(null);
  useEffect(() => { const t = setTimeout(() => setQ(term.trim()), 300); return () => clearTimeout(t); }, [term]);

  const query = new URLSearchParams(Object.entries({ q, owner, source: sources.join(',') }).filter(([, v]) => v)).toString();
  const { data, setData, error, loading, refreshing, pull, reload } = useApi<Item[]>(`/api/pipeline${query ? `?${query}` : ''}`);
  const stages = useMemo(() => home?.stages ?? [], [home?.stages]);
  const columns = useMemo(() => stages.map((s) => ({ key: s.key, label: s.key, color: s.color, items: (data ?? []).filter((x) => x.stage === s.key) })), [data, stages]);
  const on = [owner, sources.length].filter(Boolean).length;

  const move = async (item: Item, stage: string) => {
    setData((d) => d && d.map((x) => (x.id === item.id ? { ...x, stage } : x)));
    try { await api(`/api/contacts/${item.id}`, { method: 'PATCH', json: { stage } }); tap('success'); void refresh().catch(() => {}); }
    catch (e) { Alert.alert('Not moved', (e as Error).message); }
    await reload(); // closing a lead also changes its follow-up and outcome
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: space.sm, gap: 10 }}>
      <Stack.Screen options={{ title: 'Pipeline', headerRight: () => (
        <Pressable onPress={() => setFiltering(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel={on ? `Filters, ${on} on` : 'Filters'} style={{ flexDirection: 'row', gap: 4, alignItems: 'center', paddingHorizontal: 12 }}>
          <Icon name="filter" size={22} color={c.brand} />{on > 0 && <Text v="small" tone="brand" style={{ fontWeight: '700' }}>{on}</Text>}
        </Pressable>
      ) }} />
      <View style={{ marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: c.surface }}>
        <Icon name="search" size={17} color={c.ink3} />
        <TextInput value={term} onChangeText={setTerm} placeholder="Search name, phone or email" accessibilityLabel="Search" placeholderTextColor={c.ink3} autoCorrect={false} style={{ flex: 1, height: 42, fontSize: 16, color: c.ink }} />
      </View>
      {!!error && <View style={{ marginHorizontal: space.lg }}><ErrorNote text={error} onRetry={reload} /></View>}
      {loading && !data ? <Loading /> : (
        <Board columns={columns} refreshing={refreshing} onRefresh={() => void pull()} empty="No leads here"
          card={(l) => {
            const f = followUp(l.nextFollowUp), closed = stages.find((s) => s.key === l.stage)?.closed;
            return (
              <Pressable onPress={() => { tap(); router.push(`/lead/${l.id}`); }} onLongPress={() => { tap('medium'); setMoving(l); }} accessibilityRole="button" accessibilityLabel={`${l.fullName}, open`}
                style={({ pressed }) => ({ backgroundColor: c.surface, borderRadius: radius.md, padding: 12, gap: 6, opacity: pressed ? 0.8 : 1 })}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text v="strong" style={{ flex: 1 }} numberOfLines={1}>{l.fullName}</Text>
                  {l.owner && <Avatar name={l.owner.name} color={l.owner.color} size={24} />}
                </View>
                <Text v="small" tone="ink3" numberOfLines={1}>{[l.course ?? l.phone, l.source].filter(Boolean).join(' · ')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text v="caption" tone={closed ? 'ink2' : f?.late ? 'danger' : f?.isToday ? 'warn' : 'ink3'} style={{ flex: 1 }} numberOfLines={1}>{closed ? l.outcomeReason ?? '' : f ? f.label : 'No follow-up'}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}><Icon name="call" size={11} color={c.ink3} /><Text v="caption" tone="ink3">{l.callAttempts}</Text></View>
                  <Pressable onPress={() => { tap(); setMoving(l); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Move ${l.fullName}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text v="caption" tone="brand" style={{ fontWeight: '700' }}>Move</Text><Icon name="move" size={14} color={c.brand} />
                  </Pressable>
                </View>
              </Pressable>
            );
          }} />
      )}
      {moving && <ChoiceSheet title={`Move ${moving.fullName} to`} value={moving.stage} close={() => setMoving(null)} options={stages.map((s) => ({ id: s.key, name: s.key, color: s.color, sub: s.hint }))}
        onPick={(k) => confirmStage(moving.fullName, stages.find((s) => s.key === k)!, () => void move(moving, k))} />}
      {filtering && (
        <Sheet title="Filter pipeline" close={() => setFiltering(false)} footer={<><Button label="Clear" kind="ghost" onPress={() => { setOwner(''); setSources([]); }} /><Button label="Done" style={{ flex: 1 }} onPress={() => setFiltering(false)} /></>}>
          <Select label="Owner" value={owner} onChange={setOwner} options={[{ id: '', name: 'Everyone' }, ...(home?.team ?? []).map((m) => ({ id: m.id, name: m.id === home?.me.id ? `${m.name} (you)` : m.name }))]} />
          {!!home?.lists && <Group title="Came from">{home.lists.sources.map((s) => <Chip key={s} label={s} on={sources.includes(s)} onPress={() => setSources((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))} />)}</Group>}
          <Text v="caption" tone="ink3">Closed columns show the last 30 days.</Text>
        </Sheet>
      )}
    </View>
  );
}
