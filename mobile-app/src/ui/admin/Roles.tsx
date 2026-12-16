import { useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { siteConfig } from '@/lib/website';
import { Button, Card, ErrorNote, Field, Row, Section, Text } from '../kit';
import { Select } from '../Select';
import { ask, useBusy, type AdminProps, type Config } from './common';

type Role = { id: string; name: string; permissions: Record<string, number> };
type Draft = { id?: string; name: string; permissions: Record<string, number> };
const START = { dashboard: 1, leads: 1, pipeline: 1, followups: 1, tasks: 1, calendar: 1, messages: 2, email: 2 };

export function Roles({ d, refreshAll }: AdminProps) {
  const { data: cfg, error, reload } = useApi<Config>('config', '', siteConfig);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, run] = useBusy();
  if (error) return <ErrorNote text={error} onRetry={reload} />;
  if (!d || !cfg) return null;

  if (!draft) return (
    <>
      <Text v="small" tone="ink2">A role decides which parts of Zentra someone sees, and whether they see only their own records or everyone’s. Owners always have everything.</Text>
      <Button label="New role" icon="add" onPress={() => setDraft({ name: '', permissions: { ...START } })} />
      <Card pad={false}>{(d as Role[]).map((r) => <Row key={r.id} icon="lock" title={r.name} onPress={() => setDraft({ id: r.id, name: r.name, permissions: { ...r.permissions } })} />)}</Card>
    </>
  );

  // Pages that show leads need Leads access; switching Leads off hides them too. Same rule as the website.
  const setLevel = (key: string, v: number) => setDraft((x) => {
    if (!x) return x;
    const p = { ...x.permissions, [key]: v };
    const needs = cfg.modules.find((m) => m.key === key)?.needs;
    if (needs && v > 0 && !(p[needs] > 0)) p[needs] = 1;
    if (v === 0) for (const m of cfg.modules) if (m.needs === key) p[m.key] = 0;
    return { ...x, permissions: p };
  });
  const done = () => { refreshAll(); setDraft(null); };
  return (
    <>
      <Field label="Role name" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} placeholder="e.g. Counsellor" />
      {[...new Set(cfg.modules.map((m) => m.group))].map((g) => (
        <Section key={g} title={g}>
          <Card style={{ gap: 14 }}>
            {cfg.modules.filter((m) => m.group === g).map((m) => {
              // Levels with the same wording are one choice ("Show" saves as 2), the same as on the website.
              const options = m.levels.map((name, i) => ({ id: String(i === 1 && m.levels[2] === name ? 2 : i), name })).filter((o, i) => m.levels.indexOf(o.name) === i);
              const level = Math.max(0, Math.min(2, draft.permissions[m.key] ?? 0));
              const value = options.find((o) => o.name === m.levels[level])?.id ?? '0';
              return <Select key={m.key} label={m.label} hint={m.help} value={value} options={options} onChange={(v) => setLevel(m.key, Number(v))} />;
            })}
          </Card>
        </Section>
      ))}
      <Button label={draft.id ? 'Save role' : 'Add role'} busy={busy === 'save'} disabled={!draft.name.trim()} onPress={() => void run('save', async () => { await api('/api/config/roles', { json: draft }); done(); })} />
      {draft.id && <Button label="Delete role" kind="danger" onPress={() => ask(`Delete the ${draft.name} role?`, 'This cannot be undone.', 'Delete', async () => { await api(`/api/config/roles?id=${draft.id}`, { method: 'DELETE' }); done(); })} />}
      <Button label="Cancel" kind="ghost" onPress={() => setDraft(null)} />
    </>
  );
}
