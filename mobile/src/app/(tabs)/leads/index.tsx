import { router, Stack, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, View } from 'react-native';
import { api } from '@/lib/api';
import { followUp } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { LeadLite } from '@/lib/types';
import { Icon } from '@/ui/Icon';
import { Chip, ChipRow, Divider, Empty, ErrorNote, Text } from '@/ui/kit';
import { radius, space, useTheme } from '@/ui/theme';
import { LeadRow } from '@/ui/rows';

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
  const [stage, setStage] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<LeadLite[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const req = useRef(0);

  useEffect(() => { if (fromParams) { setView(fromParams); setStage(null); } }, [fromParams]);

  const openStages = (home?.stages ?? []).filter((s) => !s.closed).map((s) => s.key).join(',');
  const query = useCallback((p: number) => {
    const f: Record<string, string> = { per: '40', page: String(p), ...VIEWS.find((v) => v[0] === view)![2] };
    if (view === 'open') f.stage = openStages;
    if (stage) f.stage = stage;
    if (view === 'today' || view === 'overdue') { f.sort = 'nextFollowUp'; f.dir = 'asc'; }
    if (q.trim()) f.q = q.trim();
    if (!f.stage) delete f.stage;
    return '/api/contacts?' + new URLSearchParams(f).toString();
  }, [view, stage, q, openStages]);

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
  useEffect(() => { const t = setTimeout(() => void load('fresh'), q ? 300 : 0); return () => clearTimeout(t); }, [view, stage, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) { first.current = false; return; } void load('quiet'); }, [load]));

  const color = (s: string) => home?.stages.find((x) => x.key === s)?.color ?? c.ink3;
  const sub = (l: LeadLite) => {
    const f = followUp(l.nextFollowUp);
    return f && (view === 'today' || view === 'overdue') ? `Follow up ${f.label}` : l.course ?? l.source;
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{
        title: 'Leads',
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
            <ChipRow>{VIEWS.map(([k, l]) => <Chip key={k} label={l} on={view === k && !stage} onPress={() => { setView(k); setStage(null); }} />)}</ChipRow>
            <ChipRow>{(home?.stages ?? []).map((s) => <Chip key={s.key} label={s.key} color={s.color} on={stage === s.key} onPress={() => setStage(stage === s.key ? null : s.key)} />)}</ChipRow>
            {!!error && <ErrorNote text={error} onRetry={() => load('fresh')} />}
            {!loading && <Text v="caption" tone="ink3" style={{ marginLeft: 4 }}>{total} {total === 1 ? 'lead' : 'leads'}</Text>}
          </View>
        }
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 120 }}
        renderItem={({ item, index }) => (
          <View style={{ backgroundColor: c.surface, borderTopLeftRadius: index === 0 ? radius.lg : 0, borderTopRightRadius: index === 0 ? radius.lg : 0,
            borderBottomLeftRadius: index === items.length - 1 ? radius.lg : 0, borderBottomRightRadius: index === items.length - 1 ? radius.lg : 0, overflow: 'hidden' }}>
            {index > 0 && <Divider inset={70} />}
            <LeadRow l={item} color={color(item.stage)} sub={sub(item)} />
          </View>
        )}
        ListEmptyComponent={loading ? <ActivityIndicator color={c.brand} style={{ marginTop: 40 }} /> : (
          <Empty icon="leads" title={q ? 'No leads match' : 'Nothing here'} body={q ? 'Try a different name, phone or email.' : view === 'today' ? 'No follow-ups due today. Nice.' : view === 'overdue' ? 'Nothing overdue.' : 'New leads appear here as they arrive.'} />
        )}
        ListFooterComponent={more ? <ActivityIndicator color={c.brand} style={{ marginVertical: 20 }} /> : undefined}
      />
    <Pressable onPress={() => router.push('/lead/new')} accessibilityRole="button" accessibilityLabel="Add a lead"
style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: Platform.OS === 'ios' ? 100 : 24, width: 56, height: 56, borderRadius: 28, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } })}>
<Icon name="add" size={28} color="#fff" />
</Pressable>
</View>
  );
}
