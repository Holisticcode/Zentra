import { useState } from 'react';
import { api } from '@/lib/api';
import { upload } from '@/lib/files';
import {
  autoMatch, DATE_FIELDS, detectDateOrder, IGNORED_COLUMN, isExcelDamaged, LEAD_FIELDS,
  type DateOrder, type ImportOptions, type ImportResult, type ImportRow,
} from '@/lib/leadimport-shared';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { Button, Card, Section, Text } from '../kit';
import { Select } from '../Select';
import { Toggle, useBusy, type AdminProps } from './common';

type Parsed = { name: string; headers: string[]; rows: Record<string, string>[] };
const CHUNK = 500, LIMIT = 10000;

/** Choose a file, check what would happen (nothing is saved), then import. Follows the website's lead uploader. */
export function ImportLeads({ refreshAll }: AdminProps) {
  const { can } = useSession();
  const { data: team } = useApi<{ id: string; name: string }[]>('/api/team');
  const [file, setFile] = useState<Parsed | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [dateOrder, setDateOrder] = useState<DateOrder>('dmy');
  const [existing, setExisting] = useState<'update' | 'skip'>('update');
  const [keepExtras, setKeepExtras] = useState(true);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [check, setCheck] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState('');
  const [busy, run] = useBusy();
  const canAdd = can('cfg_employees', 2);

  const reset = () => { setFile(null); setCheck(null); setDone(null); setPicked({}); setProblem(''); };
  /** Any change means the last check no longer describes what will happen. */
  const change = (fn: () => void) => { fn(); setCheck(null); };
  const dates = (f: Parsed, m: Record<string, string>) => detectDateOrder(f.rows.flatMap((r) => DATE_FIELDS.map((k) => (m[k] ? r[m[k]] : '')).filter(Boolean)));

  const choose = () => run('read', async () => {
    let name = '';
    const p = await upload<Omit<Parsed, 'name'>>('/api/contacts/import/parse', {}, (n) => { name = n; });
    if (!p) return;
    if (!p.rows.length) throw Error('That file has no rows.');
    const f = { name, headers: p.headers.filter(Boolean), rows: p.rows }, m = autoMatch(f.headers);
    reset(); setFile(f); setMap(m); setDateOrder(dates(f, m).order ?? 'dmy');
  });

  if (!file) return (
    <Card style={{ gap: 12 }}>
      <Text v="small" tone="ink2">Choose an export from Bigin, Zoho or Meta, or any CSV or Excel file with up to 10,000 rows. You check the result before anything is saved. Uploading the same export again updates those leads.</Text>
      <Button label="Choose a file" icon="folder" busy={busy === 'read'} onPress={() => void choose()} />
    </Card>
  );

  const ownerOf = (r: Record<string, string>) => (r[map.owner] ?? '').trim();
  const names = map.owner ? [...new Set(file.rows.map(ownerOf).filter(Boolean))].sort() : [];
  const owners = Object.fromEntries(names.map((n) => [n, picked[n] ?? team?.find((t) => t.name.toLowerCase() === n.toLowerCase())?.id ?? (canAdd ? '__new' : '')]));
  const extras = file.headers.filter((h) => !Object.values(map).includes(h) && !IGNORED_COLUMN.test(h) && file.rows.some((r) => (r[h] ?? '').trim()));
  const damaged = map.phone ? file.rows.filter((r) => isExcelDamaged(r[map.phone])).length : 0;
  const identified = !!(map.fullName || map.firstName || map.phone || map.email);
  const order = dates(file, map);
  const rows = (): ImportRow[] => file.rows.map((r, i) => ({
    line: i + 2,
    fields: Object.fromEntries(Object.entries(map).filter(([, h]) => h).map(([k, h]) => [k, r[h] ?? ''])),
    extras: keepExtras ? Object.fromEntries(extras.map((h) => [h, r[h] ?? ''])) : {},
  }));
  const options: ImportOptions = { dateOrder, existing, keepExtras, owners, fileName: file.name };
  const send = (part: ImportRow[], dryRun: boolean) => api<ImportResult>('/api/contacts/import', { json: { rows: part, options, dryRun } });

  const save = () => run('import', async () => {
    const all = rows(), total: ImportResult = { created: 0, updated: 0, unchanged: 0, skipped: 0, newEmployees: [], problems: [] };
    setProgress(0); setProblem('');
    try {
      for (let i = 0; i < all.length; i += CHUNK) {
        const r = await send(all.slice(i, i + CHUNK), false);
        for (const k of ['created', 'updated', 'unchanged', 'skipped'] as const) total[k] += r[k];
        total.newEmployees.push(...r.newEmployees); total.problems.push(...r.problems);
        setProgress(Math.min(all.length, i + CHUNK));
      }
    } catch (e) {
      setProblem(`${(e as Error).message} At least ${total.created + total.updated} rows were saved before this. Uploading the file again carries on safely.`);
    }
    setDone(total); setCheck(null); refreshAll();
  });

  const columns = [{ id: '', name: 'Not in this file' }, ...file.headers.map((h) => ({ id: h, name: h }))];
  const shown = done ?? check;
  return (
    <>
      <Card style={{ gap: 8 }}>
        <Text v="strong">{file.name}</Text>
        <Text v="small" tone="ink2">{file.rows.length} {file.rows.length === 1 ? 'row' : 'rows'} · {file.headers.length} columns · {Object.values(map).filter(Boolean).length} matched</Text>
        {file.rows.length >= LIMIT && <Text v="small" tone="warn">Only the first 10,000 rows are read. If the file has more, split it and upload each part.</Text>}
        <Button label="Choose another file" kind="secondary" size="sm" disabled={!!busy} onPress={reset} />
      </Card>
      {!done && <>
        <Section title="Columns">
          <Card style={{ gap: 14 }}>
            {LEAD_FIELDS.map((f) => (
              <Select key={f.key} label={f.label} hint={f.hint} disabled={!!busy} value={map[f.key] ?? ''} options={columns}
                onChange={(h) => change(() => setMap({ ...Object.fromEntries(Object.entries(map).filter(([k, v]) => k !== f.key && v !== h)), ...(h ? { [f.key]: h } : {}) }))} />
            ))}
            {extras.length > 0 && <>
              <Toggle label="Keep the other columns on each lead" value={keepExtras} disabled={!!busy} onChange={(v) => change(() => setKeepExtras(v))} />
              <Text v="caption" tone="ink3">{extras.join(', ')}</Text>
            </>}
          </Card>
        </Section>
        <Section title="Options">
          <Card style={{ gap: 14 }}>
            <Select label="Dates in this file" disabled={!!busy} value={dateOrder} options={[{ id: 'dmy', name: 'Day / Month / Year' }, { id: 'mdy', name: 'Month / Day / Year' }]}
              onChange={(v) => change(() => setDateOrder(v as DateOrder))}
              hint={order.conflict ? 'This file mixes both orders. Check a few leads after importing.' : order.order ? `Worked out from “${order.example}”.` : 'If the dates could be read either way, please check this.'} />
            <Select label="Leads already in Zentra" disabled={!!busy} value={existing} options={[{ id: 'update', name: 'Update them with this file' }, { id: 'skip', name: 'Leave them as they are' }]}
              onChange={(v) => change(() => setExisting(v as 'update' | 'skip'))} hint="Empty cells never wipe what’s already saved." />
          </Card>
        </Section>
        {names.length > 0 && <Section title="Owners">
          <Card style={{ gap: 14 }}>
            {names.map((n) => (
              <Select key={n} label={n} disabled={!!busy} value={owners[n]} onChange={(v) => change(() => setPicked({ ...picked, [n]: v }))}
                options={[...(canAdd ? [{ id: '__new', name: `Add “${n}” as a new employee` }] : []), { id: '', name: 'No owner' }, ...(team ?? [])]} />
            ))}
          </Card>
        </Section>}
        {damaged > 0 && <Text v="small" tone="warn">Excel saved {damaged} mobile {damaged === 1 ? 'number' : 'numbers'} like 6.28137E+12, so the digits are lost. {damaged === 1 ? 'That lead is' : 'Those leads are'} imported without a mobile.</Text>}
        {!identified && <Text v="small" tone="danger">Match a name, mobile or email column first.</Text>}
        {!check
          ? <Button label="Check file" busy={busy === 'check'} disabled={!identified} onPress={() => void run('check', async () => setCheck(await send(rows(), true)))} />
          : <Button label={busy === 'import' ? `Importing ${progress} of ${file.rows.length}` : `Import: add ${check.created}, update ${check.updated}`}
              disabled={!!busy || check.created + check.updated === 0} onPress={() => void save()} />}
      </>}
      {!!problem && <Text v="small" tone="danger">{problem}</Text>}
      {shown && <Section title={done ? (problem ? 'Import stopped early' : 'Import finished') : 'What will happen (nothing saved yet)'}>
        <Card style={{ gap: 8 }}>
          <Text>{done ? 'Added' : 'Will add'}: {shown.created}</Text>
          <Text>{done ? 'Updated' : 'Will update'}: {shown.updated}</Text>
          <Text>Already up to date: {shown.unchanged}</Text>
          <Text>Skipped: {shown.skipped}</Text>
          {shown.newEmployees.length > 0 && <Text v="small" tone="ink2">New employees, without sign-in: {[...new Set(shown.newEmployees)].join(', ')}</Text>}
          {shown.problems.slice(0, 50).map((p, i) => <Text key={i} v="small" tone="ink2">Row {p.line}, {p.name}: {p.message}</Text>)}
          {shown.problems.length > 50 && <Text v="small" tone="ink3">And {shown.problems.length - 50} more.</Text>}
        </Card>
      </Section>}
    </>
  );
}
