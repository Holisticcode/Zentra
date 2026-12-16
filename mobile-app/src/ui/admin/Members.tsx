import { useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { siteConfig } from '@/lib/website';
import { Button, Card, Chip, ChipRow, Empty, ErrorNote, Field, Loading, Text } from '../kit';
import type { Values } from '../Editor';
import { Select } from '../Select';
import { ask, Head, OneTime, pickValues, Toggle, useBusy, when, type AdminProps, type Config } from './common';

type Person = {
  id: string; name: string; email: string | null; phone: string | null; color: string; active: boolean; role: string; roleId: string | null; canLogin: boolean;
  lastLoginAt: string | null; employeeCode: string | null; designationId: string | null; departmentId: string | null; shiftId: string | null; managerId: string | null; joinedOn: string | null;
};
type Item = { id: string; kind: string; name: string; active: boolean };
type Access = { id: number; name: string; current: boolean; canOwner: boolean; access: string | null; roles: { id: string; name: string }[]; seatsLeft: number };

const COLORS = ['#5B47E0', '#0EA5E9', '#8B5CF6', '#F59E0B', '#10B981', '#EF4444', '#EC4899', '#64748B'];
const FIELDS = 'name employeeCode email phone designationId departmentId shiftId managerId access joinedOn:day canLogin:bool active:bool';
const LABELS = { employeeCode: 'Employee code', phone: 'Mobile', designationId: 'Designation', departmentId: 'Department', shiftId: 'Shift', managerId: 'Reports to', canLogin: 'Can sign in', active: 'Gets new leads', joinedOn: 'Joined on' };
const NONE = { id: '', name: 'None' };

export function Members({ d, edit, refreshAll }: AdminProps) {
  const { home } = useSession();
  const { data: cfg, error, reload } = useApi<Config>('config', '', siteConfig);
  const { data: items } = useApi<Item[]>('/api/config/master');
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [limit, setLimit] = useState(30);
  const [secret, setSecret] = useState<string[] | null>(null);
  const [companies, setCompanies] = useState<Person | null>(null);
  const [busy, run] = useBusy();

  if (error) return <ErrorNote text={error} onRetry={reload} />;
  if (!d || !cfg || !home) return null;
  const team = d as Person[];
  const changed = () => { refreshAll(); void reload(); };
  const list = (kind: string, current?: string | null) => [NONE, ...(items ?? []).filter((i) => i.kind === kind && (i.active || i.id === current))];
  const nameOf = (id: string | null) => items?.find((i) => i.id === id)?.name;
  const full = !!cfg.seats && cfg.seats.used >= cfg.seats.max;

  const saved = (person: Values) => (r: Values) => {
    changed();
    if (r?.password) setSecret([`Email: ${person.email}`, `Password: ${r.password}`]);
  };
  const form = (m?: Person) => {
    const self = !!m && m.id === home.me.id;
    const values: Values = m
      ? { ...pickValues(m, FIELDS), access: m.role === 'owner' ? 'owner' : m.roleId ?? '', canLogin: m.canLogin, active: m.active }
      : { canLogin: !full, active: true, access: cfg.roles.find((r) => r.name === 'Member')?.id ?? cfg.roles[0]?.id ?? '', designationId: '', departmentId: '', shiftId: '', managerId: '' };
    edit({
      title: m ? `Edit ${m.name}` : 'Add employee', labels: LABELS, values,
      // Nobody changes their own access or sign-in.
      fields: self ? FIELDS.replace(' access', '').replace(' canLogin:bool', '') : FIELDS,
      choices: {
        designationId: list('designation', m?.designationId), departmentId: list('department', m?.departmentId), shiftId: list('shift', m?.shiftId),
        managerId: [NONE, ...team.filter((x) => x.id !== m?.id).map((x) => ({ id: x.id, name: x.name }))],
        access: [...(home.me.isOwner ? [{ id: 'owner', name: 'Owner (everything)' }] : []), ...cfg.roles],
      },
      submit: (v) => {
        const person: Values = { ...v, id: m?.id, color: m?.color ?? COLORS[team.length % COLORS.length] };
        return api<Values>('/api/team', { json: person }).then((r) => { saved(person)(r); return r; });
      },
    });
  };
  const patch = (m: Person, change: Partial<Person>) => run(m.id, async () => {
    const person = { ...m, ...change };
    saved(person)(await api<Values>('/api/team', { json: person }));
  });
  const s = q.trim().toLowerCase();
  const shown = team.filter((m) => (!dept || m.departmentId === dept) && (!s || [m.name, m.email, m.phone, m.employeeCode, nameOf(m.designationId)].some((v) => v?.toLowerCase().includes(s))));
  const departments = (items ?? []).filter((i) => i.kind === 'department');

  if (companies) return <CompanyAccess person={companies} onDone={() => setCompanies(null)} />;
  return (
    <>
      {cfg.seats && <Text v="small" tone="ink2">{cfg.seats.used} of {cfg.seats.max} sign-ins used</Text>}
      {secret && <OneTime title="New sign-in" lines={secret} note="Send these to them now. The password is shown only once." onDone={() => setSecret(null)} />}
      <Button label="Add employee" icon="personAdd" onPress={() => form()} />
      <Field label="Search" value={q} onChangeText={setQ} autoCorrect={false} autoCapitalize="none" placeholder="Name, email, mobile or code" />
      {departments.length > 0 && <ChipRow>{[{ id: '', name: 'All departments' }, ...departments].map((x) => <Chip key={x.id} label={x.name} on={dept === x.id} onPress={() => setDept(x.id)} />)}</ChipRow>}
      {shown.slice(0, limit).map((m) => {
        const self = m.id === home.me.id, locked = m.role === 'owner' && !home.me.isOwner;
        const access = m.role === 'owner' ? 'Owner' : cfg.roles.find((r) => r.id === m.roleId)?.name ?? 'No role';
        return (
          <Card key={m.id} style={{ gap: 6 }}>
            <Head title={m.name + (self ? ' (you)' : '')} sub={[access, nameOf(m.designationId), nameOf(m.departmentId), m.email, m.phone].filter(Boolean).join(' · ')} onPress={locked ? undefined : () => form(m)} />
            <Toggle label={m.canLogin ? `Can sign in${m.lastLoginAt ? ` · last ${when(m.lastLoginAt)}` : ' · not yet'}` : 'Can sign in'} value={m.canLogin} disabled={self || locked || !!busy} onChange={(v) => void patch(m, { canLogin: v })} />
            <Toggle label="Gets new leads" value={m.active} disabled={locked || !!busy} onChange={(v) => void patch(m, { active: v })} />
            {!self && !locked && m.canLogin && <Button label="New password" kind="secondary" size="sm" onPress={() =>
              ask(`Make a new password for ${m.name}?`, 'Their current password stops working, in every company they sign in to.', 'Make new password', async () => {
                const r = await api<{ password: string }>(`/api/team/${m.id}/password`, { method: 'POST' });
                setSecret([`Email: ${m.email}`, `Password: ${r.password}`]);
              })} />}
            {!self && m.canLogin && <Button label="Company access" kind="secondary" size="sm" onPress={() => setCompanies(m)} />}
            {!self && !locked && <Button label="Remove" kind="danger" size="sm" onPress={() =>
              ask(`Remove ${m.name}?`, `Their leads become unassigned${m.canLogin ? ' and they can no longer sign in' : ''}.`, 'Remove', async () => { await api(`/api/team?id=${m.id}`, { method: 'DELETE' }); changed(); })} />}
          </Card>
        );
      })}
      {!shown.length && <Empty icon="person" title={team.length ? 'No one matches' : 'No employees yet'} />}
      {limit < shown.length && <Button label="Show more" kind="secondary" onPress={() => setLimit(limit + 30)} />}
    </>
  );
}

/** Which companies this person can open, limited to the ones you manage too. */
function CompanyAccess({ person, onDone }: { person: Person; onDone: () => void }) {
  const url = `/api/team/${person.id}/companies`;
  const { data, setData, error, loading, reload } = useApi<{ companies: Access[] }>(url);
  const [busy, run] = useBusy();
  return (
    <>
      <Text v="h2">Companies {person.name} can open</Text>
      <Text v="small" tone="ink2">They sign in once and switch between these. Each company has its own role for them.</Text>
      {loading && !data && <Loading />}
      {error && <ErrorNote text={error} onRetry={reload} />}
      {data?.companies.map((co) => co.current
        ? <Card key={co.id}><Text v="strong">{co.name}</Text><Text v="small" tone="ink3">This company. Change it by editing the person.</Text></Card>
        : <Select key={co.id} label={co.name} value={co.access ?? ''} disabled={!!busy || (co.access === 'owner' && !co.canOwner)}
            hint={co.access ? undefined : `${co.seatsLeft} sign-ins left on its licence`}
            options={[{ id: '', name: 'No access' }, ...(co.canOwner || co.access === 'owner' ? [{ id: 'owner', name: 'Owner (everything)' }] : []), ...co.roles]}
            onChange={(access) => void run('access', async () => setData(await api<{ companies: Access[] }>(url, { json: { tenantId: co.id, access } })))} />)}
      {data && data.companies.length <= 1 && <Text v="small" tone="ink2">You only manage this company.</Text>}
      <Button label="Back to team" kind="secondary" onPress={onDone} />
    </>
  );
}
