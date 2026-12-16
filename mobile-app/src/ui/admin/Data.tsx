import { useState } from 'react';
import { api } from '@/lib/api';
import { shareFile, upload } from '@/lib/files';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { siteConfig } from '@/lib/website';
import { DayField } from '../DateFields';
import { Button, Card, Chip, ChipRow, ErrorNote, Section, Text } from '../kit';
import { Select } from '../Select';
import { useBusy, type AdminProps, type Config } from './common';

/** What can be downloaded, and the permission the server asks for. */
const EXPORTS: { id: string; name: string; perm: string; min: number; dated?: boolean }[] = [
  { id: 'contacts', name: 'Leads', perm: 'leads', min: 1, dated: true }, { id: 'tasks', name: 'Tasks', perm: 'tasks', min: 1 },
  { id: 'calls', name: 'Calls', perm: 'calls', min: 1, dated: true }, { id: 'attendance', name: 'Attendance', perm: 'team', min: 1, dated: true },
  { id: 'revenue', name: 'Revenue', perm: 'insights', min: 1, dated: true }, { id: 'employees', name: 'Employees', perm: 'cfg_employees', min: 2 },
  { id: 'master', name: 'Master data', perm: 'cfg_master', min: 2 },
];
type Parsed = { headers: string[]; rows: Record<string, string>[] };
type Result = { created: number; skipped: number; errors: string[] };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

export function Data({ refreshAll }: AdminProps) {
  const { can } = useSession();
  const exports = EXPORTS.filter((x) => can(x.perm, x.min));
  const [what, setWhat] = useState(exports[0]?.id ?? '');
  const [format, setFormat] = useState('xlsx');
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [busy, run] = useBusy();
  const dated = exports.find((x) => x.id === what)?.dated;
  const download = () => run('export', () => {
    const p = [`type=${what}`, `format=${format}`, dated && from && `from=${from}`, dated && to && `to=${to}`].filter(Boolean).join('&');
    return shareFile(`/api/data/export?${p}`, `zentra-${what}.${format}`);
  });
  return (
    <>
      {!exports.length && <Text tone="ink2">Your role doesn’t include any data you can download.</Text>}
      {exports.length > 0 && <Section title="Download data">
        <Card style={{ gap: 14 }}>
          <Select label="What" value={what} options={exports} onChange={setWhat} />
          <ChipRow>{[['xlsx', 'Excel'], ['csv', 'CSV']].map(([k, l]) => <Chip key={k} label={l} on={format === k} onPress={() => setFormat(k)} />)}</ChipRow>
          {dated && <><DayField label="From (optional)" value={from} onChange={setFrom} /><DayField label="To (optional)" value={to} onChange={setTo} /></>}
          <Button label="Download" busy={busy === 'export'} disabled={!what} onPress={() => void download()} />
        </Card>
      </Section>}
      {can('data', 2) && <Upload onDone={refreshAll} />}
    </>
  );
}

function Upload({ onDone }: { onDone: () => void }) {
  const { data: cfg, error, reload } = useApi<Config>('config', '', siteConfig);
  const [type, setType] = useState('employees');
  const [file, setFile] = useState<Parsed | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [busy, run] = useBusy();
  if (error) return <ErrorNote text={error} onRetry={reload} />;
  const t = cfg?.importTypes[type];
  if (!cfg || !t) return null;

  const choose = () => run('read', async () => {
    setResult(null);
    const p = await upload<Parsed>('/api/data/parse');
    if (!p) return;
    if (!p.rows.length) throw Error('That file has no rows.');
    const auto: Record<string, string> = {};
    for (const f of t.fields) {
      const h = p.headers.find((x) => norm(x) === norm(f.label) || norm(x) === norm(f.key))
        ?? p.headers.find((x) => norm(x) && (norm(x).includes(norm(f.label)) || norm(f.label).includes(norm(x))));
      if (h) auto[f.key] = h;
    }
    setMap(auto); setFile(p);
  });
  const save = () => run('import', async () => {
    const rows = file!.rows.map((r) => Object.fromEntries(t.fields.map((f) => [f.key, map[f.key] ? r[map[f.key]] ?? '' : ''])));
    setResult(await api<Result>('/api/data/import', { json: { type, rows } })); setFile(null); onDone();
  });
  const template = () => run('template', () => shareFile('', `zentra-${type}-template.csv`, t.fields.map((f) => f.label).join(',') + '\n'));
  return (
    <Section title="Upload data">
      <Card style={{ gap: 14 }}>
        <Text v="small" tone="ink2">An Excel or CSV file whose first row has the column names. For leads, use Import leads.</Text>
        <Select label="What you’re uploading" value={type} disabled={!!busy} options={Object.entries(cfg.importTypes).map(([id, x]) => ({ id, name: x.label }))}
          onChange={(v) => { setType(v); setFile(null); setResult(null); }} />
        {!file && <>
          <Button label="Choose a file" icon="folder" busy={busy === 'read'} onPress={() => void choose()} />
          <Button label="Get a blank template" kind="ghost" onPress={() => void template()} />
        </>}
        {file && <>
          <Text v="strong">{file.rows.length} {file.rows.length === 1 ? 'row' : 'rows'} found</Text>
          {t.fields.map((f) => (
            <Select key={f.key} label={f.label + (f.required ? ' (required)' : '')} hint={f.hint} value={map[f.key] ?? ''} onChange={(h) => setMap({ ...map, [f.key]: h })}
              options={[{ id: '', name: 'Not in this file' }, ...file.headers.filter(Boolean).map((h) => ({ id: h, name: h }))]} />
          ))}
          <Button label={`Import ${file.rows.length} ${file.rows.length === 1 ? 'row' : 'rows'}`} busy={busy === 'import'} disabled={t.fields.some((f) => f.required && !map[f.key])} onPress={() => void save()} />
          <Button label="Cancel" kind="ghost" disabled={!!busy} onPress={() => setFile(null)} />
        </>}
        {result && <>
          <Text v="strong">{result.created} added{result.skipped ? `, ${result.skipped} skipped (already there or incomplete)` : ''}</Text>
          {result.errors.map((e) => <Text key={e} v="small" tone="danger">{e}</Text>)}
          {type === 'employees' && result.created > 0 && <Text v="small" tone="ink2">They can’t sign in yet. Switch that on in Team members.</Text>}
        </>}
      </Card>
    </Section>
  );
}
