import { router, Stack, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, RefreshControl, View } from 'react-native';
import { api } from '@/lib/api';
import { followUp } from '@/lib/format';
import { ask, confirmStage } from '@/lib/ask';
import { useSession } from '@/lib/session';
import type { LeadLite } from '@/lib/types';
import { Icon } from '@/ui/Icon';
import { Button, Chip, ChipRow, Divider, Empty, ErrorNote, Text } from '@/ui/kit';
import { radius, space, useTheme } from '@/ui/theme';
import { LeadRow } from '@/ui/rows';
import { filterCount, filterQuery, LeadFilters, NO_FILTERS } from '@/ui/LeadFilters';
import { ChoiceSheet, Sheet } from '@/ui/Sheet';
import { WhenPick } from '@/ui/DatePick';

const VIEWS: [string, string, Record<string, string>][] = [
  ['open', 'Open', { stage: '' }],
  ['today', 'Follow up today', { followup: 'today' }],
  ['overdue', 'Overdue', { followup: 'overdue' }],
  ['uncalled', 'Not called yet', { followup: 'uncalled' }],
  ['new', 'New today', { created: 'today' }],
  ['all', 'All', {}],
];

export default function LeadsTab() {
  const { c } = useTheme();
  const { home } = useSession();
  const params = useLocalSearchParams<{ followup?: string; created?: string }>();
  const fromParams = params.followup === 'today' ? 'today' : params.followup === 'overdue' ? 'overdue' : params.followup === 'uncalled' ? 'uncalled' : params.created === 'today' ? 'new' : null;
  const [view, setView] = useState(fromParams ?? 'open');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [panel, setPanel] = useState<'' | 'filter' | 'stage' | 'owner' | 'follow'>('');
  const [picked, setPicked] = useState<string[] | null>(null); // null: not choosing
  const [when, setWhen] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<LeadLite[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const req = useRef(0);

  const [shown, setShown] = useState(fromParams);
  if (shown !== fromParams) { setShown(fromParams); if (fromParams) { setView(fromParams); setFilters(NO_FILTERS); } }

  const openStages = (home?.stages ?? []).filter((s) => !s.closed).map((s) => s.key).join(',');
  const query = useCallback((p: number) => {
    const f: Record<string, string> = { per: '40', page: String(p), ...VIEWS.find((v) => v[0] === view)![2] };
    if (view === 'open') f.stage = openStages;
    Object.assign(f, filterQuery(filters));
    if (!filters.sort && (view === 'today' || view === 'overdue')) { f.sort = 'nextFollowUp'; f.dir = 'asc'; }
    if (q.trim()) f.q = q.trim();
    if (!f.stage) delete f.stage;
    return '/api/contacts?' + new URLSearchParams(f).toString();
  }, [view, filters, q, openStages]);

  const load = useCallback(async (mode: 'fresh' | 'more' | 'pull' | 'quiet' = 'fresh') => {
    const id = ++req.current;
    const p = mode === 'more' ? page + 1 : 1;
    if (mode === 'fresh') setLoading(true); if (mode === 'more') setMore(true); if (mode === 'pull') setRefreshing(true);
    try {
      const r = await api<{ items: LeadLite[]; total: number }>(query(p));
      if (id !== req.current) return;
      setItems((x) => (mode === 'more' ? [...x, ...r.items] : r.items)); setTotal(r.total); setPage(p); setError('');
    } catch (e) { if (id === req.current) setError((e as Error).message); }
    if (id === req.current) { setLoading(false); setMore(false); setRefreshing(false); }
  }, [query, page]);

  // Searching waits until you stop typing for a moment.
  useEffect(() => { const t = setTimeout(() => void load('fresh'), q ? 300 : 0); return () => clearTimeout(t); }, [view, filters, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) { first.current = false; return; } void load('quiet'); }, [load]));

  const color = (s: string) => home?.stages.find((x) => x.key === s)?.color ?? c.ink3;
  const sub = (l: LeadLite) => {
    const f = followUp(l.nextFollowUp);
    return f && (view === 'today' || view === 'overdue') ? `Follow up ${f.label}` : l.course ?? l.source;
  };

  const on = filterCount(filters);
  const toggle = (id: string) => setPicked((p) => (p?.includes(id) ? p.filter((x) => x !== id) : [...(p ?? []), id]));
  const some = picked?.length ?? 0;
  const label = `${some} ${some === 1 ? 'lead' : 'leads'}`;
  const bulk = async (body: Record<string, unknown>) => {
    setWorking(true);
    try { await api('/api/contacts/bulk', { json: { ids: picked, ...body } }); setPicked(null); }
    catch (e) { Alert.alert('Not changed', (e as Error).message); }
    await load('quiet'); // some may have changed before a failure
    setWorking(false);
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{
        title: picked ? `${some} selected` : 'Leads',
        headerRight: () => (
          <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center', paddingHorizontal: 12 }}>
            {!picked && <Pressable onPress={() => setPanel('filter')} hitSlop={10} accessibilityRole="button" accessibilityLabel={on ? `Filters, ${on} on` : 'Filters'} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
              <Icon name="filter" size={22} color={c.brand} />{on > 0 && <Text v="small" tone="brand" style={{ fontWeight: '700' }}>{on}</Text>}
            </Pressable>}
            <Pressable onPress={() => setPicked(picked ? null : [])} hitSlop={10} accessibilityRole="button"><Text v="small" tone="brand" style={{ fontWeight: '700' }}>{picked ? 'Cancel' : 'Select'}</Text></Pressable>
          </View>
        ),
        headerSearchBarOptions: { placeholder: 'Search name, phone, email, course', onChangeText: (e) => setQ(e.nativeEvent.text), hideWhenScrolling: false, tintColor: c.brand },
      }} />
      <FlatList
        style={{ flex: 1, backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior="automatic"
        data={items}
        keyExtractor={(l) => l.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load('pull')} tintColor={c.brand} colors={[c.brand]} />}
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (!more && !loading && items.length < total) void load('more'); }}
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View style={{ gap: 10, paddingTop: space.sm, paddingBottom: space.md }}>
            <ChipRow>{VIEWS.map(([k, l]) => <Chip key={k} label={l} on={view === k} onPress={() => setView(k)} />)}</ChipRow>
            <ChipRow>{(home?.stages ?? []).map((s) => <Chip key={s.key} label={s.key} color={s.color} on={filters.stages.includes(s.key)} onPress={() => setFilters((f) => ({ ...f, stages: f.stages.includes(s.key) ? f.stages.filter((x) => x !== s.key) : [...f.stages, s.key] }))} />)}</ChipRow>
            {!!error && <ErrorNote text={error} onRetry={() => load('fresh')} />}
            {!loading && <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
              <Text v="caption" tone="ink3">{total} {total === 1 ? 'lead' : 'leads'}</Text>
              {picked ? <Pressable hitSlop={10} accessibilityRole="button" onPress={() => setPicked(some === items.length ? [] : items.map((l) => l.id))}><Text v="caption" tone="brand">{some === items.length && some ? 'Select none' : `Select the ${items.length} shown`}</Text></Pressable>
                : on > 0 && <Pressable hitSlop={10} accessibilityRole="button" onPress={() => setFilters(NO_FILTERS)}><Text v="caption" tone="brand">Clear filters</Text></Pressable>}
            </View>}
          </View>
        }
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 120 }}
        renderItem={({ item, index }) => (
          <View style={{ backgroundColor: c.surface, borderTopLeftRadius: index === 0 ? radius.lg : 0, borderTopRightRadius: index === 0 ? radius.lg : 0,
            borderBottomLeftRadius: index === items.length - 1 ? radius.lg : 0, borderBottomRightRadius: index === items.length - 1 ? radius.lg : 0, overflow: 'hidden' }}>
            {index > 0 && <Divider inset={70} />}
            <LeadRow l={item} color={color(item.stage)} sub={sub(item)} picked={picked ? picked.includes(item.id) : undefined} onPick={() => toggle(item.id)} />
          </View>
        )}
        ListEmptyComponent={loading ? <ActivityIndicator color={c.brand} style={{ marginTop: 40 }} /> : (
          <Empty icon="leads" title={q || on ? 'No leads match' : 'Nothing here'} body={q ? 'Try a different name, phone or email.' : on ? 'Try clearing a filter.' : view === 'today' ? 'No follow-ups due today. Nice.' : view === 'overdue' ? 'Nothing overdue.' : 'New leads appear here as they arrive.'} />
        )}
        ListFooterComponent={more ? <ActivityIndicator color={c.brand} style={{ marginVertical: 20 }} /> : undefined}
      />
      {picked && some > 0 && (
        <View style={{ position: 'absolute', left: 12, right: 12, bottom: Platform.OS === 'ios' ? 96 : 16, backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, padding: 10, elevation: 8, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
          {working ? <ActivityIndicator color={c.brand} style={{ height: 38 }} /> : (
            <ChipRow>
              <Button size="sm" kind="secondary" icon="move" label="Stage" onPress={() => setPanel('stage')} />
              <Button size="sm" kind="secondary" icon="person" label="Owner" onPress={() => setPanel('owner')} />
              <Button size="sm" kind="secondary" icon="alarm" label="Follow-up" onPress={() => { setWhen(null); setPanel('follow'); }} />
              <Button size="sm" kind="danger" icon="trash" label="Delete" onPress={() => ask(`Delete ${label}?`, 'Their notes and history go too. This can’t be undone.', 'Delete', () => void bulk({ action: 'delete' }))} />
            </ChipRow>
          )}
        </View>
      )}
      {panel === 'filter' && <LeadFilters value={filters} onChange={setFilters} total={total} close={() => setPanel('')} />}
      {panel === 'stage' && <ChoiceSheet title={`Move ${label} to`} close={() => setPanel('')} options={(home?.stages ?? []).map((s) => ({ id: s.key, name: s.key, color: s.color }))}
        onPick={(k) => confirmStage(label, home!.stages.find((s) => s.key === k)!, () => void bulk({ patch: { stage: k } }))} />}
      {panel === 'owner' && <ChoiceSheet title={`Give ${label} to`} close={() => setPanel('')} options={(home?.team ?? []).map((m) => ({ id: m.id, name: m.id === home?.me.id ? `${m.name} (you)` : m.name, color: m.color }))} onPick={(ownerId) => void bulk({ patch: { ownerId } })} />}
      {panel === 'follow' && <Sheet title={`Follow up ${label}`} close={() => setPanel('')} footer={<Button style={{ flex: 1 }} label={when ? `Set ${followUp(when)!.label}` : 'Clear follow-ups'} onPress={() => { setPanel(''); void bulk({ patch: { nextFollowUp: when } }); }} />}><WhenPick value={when} onChange={setWhen} /></Sheet>}
    {!picked && <Pressable onPress={() => router.push('/lead/new')} accessibilityRole="button" accessibilityLabel="Add a lead"
style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: Platform.OS === 'ios' ? 100 : 24, width: 56, height: 56, borderRadius: 28, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } })}>
<Icon name="add" size={28} color="#fff" />
</Pressable>}
</View>
  );
}
