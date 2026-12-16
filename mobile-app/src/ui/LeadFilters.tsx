import { View } from 'react-native';
import { useSession } from '@/lib/session';
import { Button, Chip } from './kit';
import { Select } from './Select';
import { Group, Sheet } from './Sheet';

export type Filters = { stages: string[]; sources: string[]; owner: string; outcome: string; created: string; sort: string };
export const NO_FILTERS: Filters = { stages: [], sources: [], owner: '', outcome: '', created: '', sort: '' };
const CREATED = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['30d', 'Last 30 days'], ['enrolled-month', 'Enrolled this month']];
const SORTS = [['', 'Newest first'], ['createdAt:asc', 'Oldest first'], ['fullName:asc', 'Name'], ['nextFollowUp:asc', 'Follow-up, soonest'], ['recentContactAt:asc', 'Longest since contact'], ['callAttempts:desc', 'Most calls']];

export const filterCount = (f: Filters) => [f.stages.length, f.sources.length, f.owner, f.outcome, f.created, f.sort].filter(Boolean).length;
/** The website API's names for these filters. */
export function filterQuery(f: Filters): Record<string, string> {
  const [sort, dir] = f.sort.split(':');
  return Object.fromEntries(Object.entries({ stage: f.stages.join(','), source: f.sources.join(','), owner: f.owner, outcome: f.outcome, created: f.created, sort, dir: dir ?? '' }).filter(([, v]) => v));
}

export function LeadFilters({ value: f, onChange, close, total }: { value: Filters; onChange: (f: Filters) => void; close: () => void; total: number }) {
  const { home } = useSession();
  const set = (p: Partial<Filters>) => onChange({ ...f, ...p });
  const flip = (list: string[], k: string) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  const team = home?.team ?? [], outcomes = home?.lists?.outcomes ?? [];
  return (
    <Sheet title="Filter leads" close={close} footer={<><Button label="Clear" kind="ghost" onPress={() => onChange(NO_FILTERS)} /><Button label={`Show ${total} ${total === 1 ? 'lead' : 'leads'}`} onPress={close} style={{ flex: 1 }} /></>}>
      <Group title="Stage">{(home?.stages ?? []).map((s) => <Chip key={s.key} label={s.key} color={s.color} on={f.stages.includes(s.key)} onPress={() => set({ stages: flip(f.stages, s.key) })} />)}</Group>
      {!!home?.lists && <Group title="Came from">{home.lists.sources.map((s) => <Chip key={s} label={s} on={f.sources.includes(s)} onPress={() => set({ sources: flip(f.sources, s) })} />)}</Group>}
      <Group title="Added">{CREATED.map(([k, l]) => <Chip key={k} label={l} on={f.created === k} onPress={() => set({ created: f.created === k ? '' : k })} />)}</Group>
      <View style={{ gap: 14 }}>
        <Select label="Owner" value={f.owner} onChange={(owner) => set({ owner })} options={[{ id: '', name: 'Anyone' }, { id: 'none', name: 'Unassigned' }, ...team.map((m) => ({ id: m.id, name: m.id === home?.me.id ? `${m.name} (you)` : m.name }))]} />
        {!!outcomes.length && <Select label="Outcome" value={f.outcome} onChange={(outcome) => set({ outcome })} options={[{ id: '', name: 'Any outcome' }, { id: 'none', name: 'No outcome yet' }, ...outcomes.map((o) => ({ id: o, name: o }))]} />}
        <Select label="Order" value={f.sort} onChange={(sort) => set({ sort })} options={SORTS.map(([id, name]) => ({ id, name }))} />
      </View>
    </Sheet>
  );
}
