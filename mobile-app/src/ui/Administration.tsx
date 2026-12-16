// The Configuration pages: what the website shows under Config, one screen each.
import { router } from 'expo-router';
import { useState } from 'react';
import { Image } from 'react-native';
import { api } from '@/lib/api';
import { pickImage, shareFile } from '@/lib/files';
import { open } from '@/lib/modules';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { siteConfig } from '@/lib/website';
import { ask, Head, OneTime, pickValues, Toggle, useBusy, when, type AdminProps, type Config } from './admin/common';
import { Data } from './admin/Data';
import { ImportLeads } from './admin/ImportLeads';
import { Integrations } from './admin/Integrations';
import { Members } from './admin/Members';
import { Roles } from './admin/Roles';
import type { Values } from './Editor';
import { Button, Card, Chip, ChipRow, Empty, Row, Section, Segmented, Text } from './kit';

export function Administration(p: AdminProps) {
  switch (p.k) {
    case 'workspace': return <Workspace {...p} />;
    case 'members': return <Members {...p} />;
    case 'roles': return <Roles {...p} />;
    case 'master': return <Master {...p} />;
    case 'templates': return <Templates {...p} />;
    case 'smtp': return <Sending {...p} />;
    case 'integrations': return <Integrations {...p} />;
    case 'keys': return <Keys {...p} />;
    case 'data': return <Data {...p} />;
    case 'import': return <ImportLeads {...p} />;
    case 'log': return <Log {...p} />;
    case 'backups': return <Backups {...p} />;
    case 'companies': return <Companies {...p} />;
    default: return null;
  }
}
const saveSettings = (json: object) => api('/api/settings', { method: 'PATCH', json });

// ------------------------------------------------------------------ company name, logo, colours, region
const ZONES = ['Australia/Melbourne', 'Australia/Sydney', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Perth', 'Pacific/Auckland', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Dubai', 'Europe/London', 'America/New_York', 'America/Los_Angeles'];
const LOCALES = [{ id: 'en-AU', name: 'Day/month/year (Australia)' }, { id: 'en-GB', name: 'Day/month/year (UK)' }, { id: 'en-IN', name: 'Day/month/year (India)' }, { id: 'en-US', name: 'Month/day/year (US)' }];
const withCurrent = (list: { id: string; name: string }[], v: string) => (list.some((x) => x.id === v) ? list : [{ id: v, name: v }, ...list]);

function Workspace({ d, edit, refreshAll }: AdminProps) {
  const { data: cfg } = useApi<Config>('config', '', siteConfig);
  const [busy, run] = useBusy();
  if (!d) return null;
  const save = (json: object) => saveSettings(json).then(refreshAll);
  const region = () => edit({
    title: 'Region', fields: 'timezone locale dialCode:number currency', values: pickValues(d, 'timezone locale dialCode currency'),
    labels: { timezone: 'Time zone', locale: 'Date format', dialCode: 'Default country calling code, without +' },
    choices: { timezone: withCurrent(ZONES.map((z) => ({ id: z, name: z })), d.timezone), locale: withCurrent(LOCALES, d.locale) },
    submit: async (v) => {
      const dialCode = String(v.dialCode).replace(/\D/g, ''), currency = String(v.currency).trim().toUpperCase();
      if (!dialCode || !/^[A-Z]{3}$/.test(currency)) throw Error('Add a calling code and a three-letter currency such as AUD.');
      await saveSettings({ timezone: v.timezone, locale: v.locale, dialCode, currency });
    },
  });
  const customColour = () => edit({
    title: 'Brand colour', fields: 'brandColor', labels: { brandColor: 'Colour code' }, hint: 'For example #5B47E0.', values: { brandColor: d.brandColor },
    submit: async (v) => {
      const brandColor = String(v.brandColor).trim();
      if (!/^#[0-9a-f]{6}$/i.test(brandColor)) throw Error('Use a colour code such as #5B47E0.');
      await saveSettings({ brandColor });
    },
  });
  const changeLogo = async () => { const logoDataUrl = await pickImage(500 * 1024); if (logoDataUrl) await save({ logoDataUrl }); };
  return (
    <>
      <Section title="Company name">
        <Card pad={false}><Row title={d.companyName} onPress={() => edit({ title: 'Company name', fields: 'companyName', labels: { companyName: 'Company name' }, values: { companyName: d.companyName }, path: '/api/settings', method: 'PATCH' })} /></Card>
      </Section>
      <Section title="Logo">
        <Card style={{ gap: 12 }}>
          {/^data:image\/(png|jpe?g|webp)/.test(d.logoDataUrl ?? '')
            ? <Image source={{ uri: d.logoDataUrl }} style={{ width: 72, height: 72, borderRadius: 12 }} resizeMode="contain" accessibilityLabel="Company logo" />
            : <Text v="small" tone="ink3">{d.logoDataUrl ? 'Your logo is an SVG, which shows on the website.' : 'No logo yet. The Zentra logo is shown.'}</Text>}
          <Button label={d.logoDataUrl ? 'Change logo' : 'Upload logo'} kind="secondary" size="sm" busy={busy === 'logo'} onPress={() => void run('logo', changeLogo)} />
          {!!d.logoDataUrl && <Button label="Remove logo" kind="ghost" size="sm" onPress={() => ask('Remove the logo?', 'The Zentra logo is shown instead.', 'Remove', () => save({ logoDataUrl: '' }))} />}
        </Card>
      </Section>
      <Section title="Brand colour" action={{ label: 'Custom', onPress: customColour }}>
        <Text v="small" tone="ink2">Now {d.brandColor}</Text>
        <ChipRow>
          {(cfg?.brandPresets ?? []).map((x) => <Chip key={x.value} label={x.name} color={x.value} on={d.brandColor?.toLowerCase() === x.value.toLowerCase()} onPress={() => void run('brand', () => save({ brandColor: x.value }))} />)}
        </ChipRow>
      </Section>
      <Section title="Region">
        <Card pad={false}><Row title={d.timezone} sub={[d.locale, `+${d.dialCode}`, d.currency].join(' · ')} onPress={region} /></Card>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ master data
const KINDS: [string, string, string][] = [
  ['department', 'Departments', 'Used on employees, the team dashboard and forecasts.'], ['designation', 'Designations', 'Job titles shown on employee cards.'],
  ['shift', 'Shifts', 'Working hours. Sign-ins after the start plus grace minutes are marked late.'], ['lead_source', 'Lead sources', 'Choices for a lead’s enquiry source.'],
  ['course', 'Courses', 'Choices for a lead’s course.'], ['task_type', 'Task types', 'Categories for tasks.'],
  ['lead_outcome', 'Lead outcomes', 'Reasons people pick on a lead. Turning one off hides it from the list; leads that have it keep it.'],
];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name, i) => ({ id: String(i + 1), name }));

function Master({ d, edit, refreshAll }: AdminProps) {
  const [kind, setKind] = useState('department');
  const [busy, run] = useBusy();
  if (!d) return null;
  const items = d as Values[], [, label, help] = KINDS.find((x) => x[0] === kind)!;
  const list = items.filter((i) => i.kind === kind), shift = kind === 'shift';
  const form = (i?: Values) => {
    const s = (i?.data ?? { start: '09:00', end: '18:00', days: [1, 2, 3, 4, 5], grace: 15 }) as Values;
    edit({
      title: i ? `Edit ${i.name}` : `Add to ${label.toLowerCase()}`, fields: shift ? 'name start:clock! end:clock! grace:number days:many' : 'name',
      labels: { start: 'Starts', end: 'Ends', grace: 'Grace minutes', days: 'Working days' }, choices: { days: DAYS },
      values: shift ? { name: i?.name ?? '', start: s.start ?? '', end: s.end ?? '', grace: s.grace ?? 0, days: (s.days ?? []).map(String) } : { name: i?.name ?? '' },
      submit: (v) => api('/api/config/master', { json: {
        ...(i ? { id: i.id, active: i.active } : {}), kind, name: v.name, sort: i?.sort ?? list.length,
        data: shift ? { ...i?.data, start: String(v.start).trim(), end: String(v.end).trim(), grace: Math.max(0, Number(v.grace) || 0), days: (v.days as string[]).map(Number).sort() } : i?.data ?? {},
      } }),
    });
  };
  const hours = (i: Values) => `${i.data?.start ?? ''} to ${i.data?.end ?? ''} · ${DAYS.filter((x) => i.data?.days?.includes(Number(x.id))).map((x) => x.name).join(', ')}`;
  return (
    <>
      <ChipRow>{KINDS.map(([k, l]) => <Chip key={k} label={`${l} ${items.filter((i) => i.kind === k).length}`} on={k === kind} onPress={() => setKind(k)} />)}</ChipRow>
      <Text v="small" tone="ink2">{help}</Text>
      <Button label="Add" icon="add" onPress={() => form()} />
      {list.map((i) => (
        <Card key={i.id} style={{ gap: 6 }}>
          <Head title={i.name} sub={shift ? hours(i) : undefined} onPress={() => form(i)} />
          <Toggle label="In use" value={i.active} disabled={!!busy} onChange={(active) => void run(i.id, async () => { await api('/api/config/master', { json: { id: i.id, name: i.name, data: i.data, sort: i.sort, active } }); refreshAll(); })} />
          <Button label="Delete" kind="danger" size="sm" onPress={() => ask(`Delete “${i.name}”?`, 'Anything using it will show it blank.', 'Delete', async () => { await api(`/api/config/master?id=${i.id}`, { method: 'DELETE' }); refreshAll(); })} />
        </Card>
      ))}
      {!list.length && <Empty title="Nothing in this list yet" />}
    </>
  );
}

// ------------------------------------------------------------------ automatic emails
function Templates({ d, edit, refreshAll }: AdminProps) {
  const { home } = useSession();
  const { data: cfg } = useApi<Config>('config', '', siteConfig);
  if (!d) return null;
  const form = (t?: Values) => edit({
    title: t ? `Edit ${t.name}` : 'New template', fields: 'name enabled:bool triggerStage subject body:long', labels: { enabled: 'On', triggerStage: 'Send when a lead moves to', body: 'Message' },
    hint: cfg ? `You can use ${cfg.templateVars.map((v) => `{{${v}}}`).join(' ')}` : undefined,
    values: t ? { ...pickValues(t, 'name subject body triggerStage'), enabled: t.enabled } : { enabled: true, triggerStage: '', body: 'Hi {{first_name}},\n\n' },
    choices: { triggerStage: [{ id: '', name: 'Don’t send automatically' }, ...(home?.stages ?? []).map((s) => ({ id: s.key, name: s.key }))] },
    submit: (v) => api('/api/templates', { json: { ...v, id: t?.id } }),
  });
  return (
    <>
      <Text v="small" tone="ink2">Each template goes out on its own when a lead moves into its stage. Leads who opted out, or have no email, are skipped.</Text>
      <Button label="Email sending settings" icon="mail" kind="secondary" onPress={() => open('smtp', '', 'Email sending')} />
      <Button label="New template" icon="add" onPress={() => form()} />
      {(d as Values[]).map((t) => (
        <Card key={t.id} style={{ gap: 6 }}>
          <Head title={t.name} sub={[t.triggerStage || 'Manual only', t.enabled ? 'On' : 'Off', t.subject].join(' · ')} onPress={() => form(t)} />
          <Button label="Delete" kind="danger" size="sm" onPress={() => ask(`Delete “${t.name}”?`, 'This cannot be undone.', 'Delete', async () => { await api(`/api/templates?id=${t.id}`, { method: 'DELETE' }); refreshAll(); })} />
        </Card>
      ))}
      {!d.length && <Empty icon="mail" title="No templates yet" />}
    </>
  );
}

const SMTP = 'smtpHost smtpPort:number smtpSecure:bool smtpUser smtpPass:secret emailFromName emailFrom emailReplyTo';
function Sending({ d, edit, refreshAll }: AdminProps) {
  const [busy, run] = useBusy();
  if (!d) return null;
  const server = () => edit({
    title: 'Mail server', fields: SMTP, path: '/api/settings', method: 'PATCH',
    values: { ...pickValues(d, SMTP), smtpSecure: !!d.smtpSecure, smtpPort: d.smtpPort ?? 587, emailFromName: d.emailFromName ?? d.companyName },
    labels: { smtpHost: 'SMTP host', smtpPort: 'Port', smtpSecure: 'SSL (port 465)', smtpUser: 'Username', smtpPass: 'Password or app password', emailFromName: 'From name', emailFrom: 'From address', emailReplyTo: 'Reply-to (optional)' },
    hint: 'A saved password shows as dots. Leave it as it is to keep it, or clear the box and type a new one.',
  });
  return (
    <>
      <Card style={{ gap: 12 }}>
        <Toggle label="Send emails" value={!!d.emailEnabled} disabled={!!busy} onChange={(emailEnabled) => void run('on', async () => { await saveSettings({ emailEnabled }); refreshAll(); })} />
        <Text v="small" tone="ink2">Until this is on, stage emails are saved as drafts on the lead.</Text>
      </Card>
      <Card pad={false}><Row icon="mail" title={d.smtpHost || 'No mail server yet'} sub={[d.emailFrom, d.smtpUser].filter(Boolean).join(' · ') || 'Connect an SMTP mailbox'} onPress={server} /></Card>
      <Button label="Send a test email" kind="secondary" onPress={() => edit({ title: 'Send a test email', fields: 'to', labels: { to: 'Send it to' }, label: 'Send', path: '/api/email/test' })} />
    </>
  );
}

// ------------------------------------------------------------------ API keys
function Keys({ d, edit, refreshAll }: AdminProps) {
  const [fresh, setFresh] = useState('');
  if (!d) return null;
  return (
    <>
      <Text v="small" tone="ink2">Keys let other systems, such as telephony, billing or your website, send calls, payments and leads here. Each key only reaches this company.</Text>
      {!!fresh && <OneTime title="Your new API key" lines={[fresh]} note="Copy it now. It’s shown only once. If it’s lost, revoke it and create another." onDone={() => setFresh('')} />}
      <Button label="Create key" icon="add" onPress={() => edit({ title: 'Create key', fields: 'name', labels: { name: 'Name it after the system, e.g. Exotel' }, label: 'Create', path: '/api/config/api-keys', after: (r) => setFresh(r.key) })} />
      {(d as Values[]).map((k) => (
        <Card key={k.id} style={{ gap: 6 }}>
          <Head title={k.name} sub={`${k.prefix}_… · ${k.lastUsedAt ? `last used ${when(k.lastUsedAt)}` : 'not used yet'}`} />
          <Button label="Revoke" kind="danger" size="sm" onPress={() => ask(`Revoke “${k.name}”?`, 'Anything using it stops working immediately.', 'Revoke', async () => { await api(`/api/config/api-keys?id=${k.id}`, { method: 'DELETE' }); refreshAll(); })} />
        </Card>
      ))}
      {!d.length && <Empty icon="lock" title="No keys yet" />}
    </>
  );
}

// ------------------------------------------------------------------ delivery log
const STATUS: Record<string, string> = { skipped: 'waiting', preview: 'not sent', merged: 'repeat enquiry' };
const platform = (p: string) => (p === 'meta' ? 'Meta' : 'Google');
function Log({ d, refreshAll }: AdminProps) {
  const { can } = useSession();
  const [tab, setTab] = useState<'webhooks' | 'syncs' | 'emails'>('webhooks');
  const [busy, run] = useBusy();
  if (!d) return null;
  const rows = d[tab] as Values[];
  const line = (r: Values) => [STATUS[r.status] ?? r.status, when(r.createdAt), r.error].filter(Boolean).join(' · ');
  const lead = (id?: string | null) => (id && can('leads') ? () => router.push(`/lead/${id}`) : undefined);
  const retry = async (id: string) => {
    const r = await api<{ status: string; error?: string }>(`/api/sync/${id}`, { method: 'POST' });
    refreshAll();
    if (r.status !== 'sent') throw Error(r.error || 'Not sent.');
  };
  return (
    <>
      <Segmented value={tab} onChange={setTab} options={[['webhooks', 'Received'], ['syncs', 'Ad platforms'], ['emails', 'Emails']]} />
      <Text v="small" tone="ink2">The last 40 of each.</Text>
      {rows.map((r) => (
        <Card key={r.id} style={{ gap: 6 }}>
          {tab === 'webhooks' && <Head title={`Lead from ${platform(r.platform)}`} sub={line(r)} onPress={lead(r.contactId)} />}
          {tab === 'syncs' && <Head title={`${r.contact?.fullName ?? 'Lead'}: ${r.eventName}`} sub={`${platform(r.platform)} · ${line(r)}`} onPress={lead(r.contact?.id)} />}
          {tab === 'emails' && <Head title={r.contact?.fullName ?? r.to} sub={`${r.subject} · ${line(r)}`} onPress={lead(r.contact?.id)} />}
          {tab === 'syncs' && r.status !== 'sent' && can('leads') && <Button label="Retry" kind="secondary" size="sm" busy={busy === r.id} onPress={() => void run(r.id, () => retry(r.id))} />}
        </Card>
      ))}
      {!rows.length && <Empty icon="history" title="Nothing here yet" />}
    </>
  );
}

// ------------------------------------------------------------------ backups
const OFTEN = [{ id: 'off', name: 'Off' }, { id: 'daily', name: 'Every day' }, { id: 'weekly', name: 'Every week' }, { id: 'monthly', name: 'Every month' }];
function Backups({ d, edit, refreshAll }: AdminProps) {
  const [busy, run] = useBusy();
  if (!d) return null;
  const schedule = () => edit({
    title: 'Automatic backups', fields: 'frequency keep:number folder', labels: { frequency: 'How often', keep: 'Keep the last', folder: 'OneDrive folder' }, values: pickValues(d, 'frequency keep folder'),
    path: '/api/backups', method: 'PATCH', choices: { frequency: OFTEN },
  });
  const status = d.connected ? `Connected to ${d.account ?? 'your OneDrive'}.`
    : d.configured ? 'Not connected. Connect it on the website (Config → Backups), because Microsoft’s sign-in needs your browser session there.'
    : 'OneDrive isn’t switched on for this server yet. Ask your Zentra provider.';
  return (
    <>
      <Section title="Back up now">
        <Card style={{ gap: 12 }}>
          <Text v="small" tone="ink2">One .zip with this company’s records and files. Passwords and access keys are never included. For a large company, download it on a computer.</Text>
          <Button label="Download backup" busy={busy === 'zip'} onPress={() => void run('zip', () => shareFile('/api/backups/download', 'zentra-backup.zip'))} />
        </Card>
      </Section>
      <Section title="Automatic backups to OneDrive">
        <Card style={{ gap: 12 }}>
          <Text v="small" tone="ink2">{status}</Text>
          {d.connected && <>
            <Head title={`${OFTEN.find((x) => x.id === d.frequency)?.name ?? d.frequency} · keeps the last ${d.keep}`} sub={`Folder: ${d.folder}`} onPress={schedule} />
            <Text v="small" tone={d.lastStatus?.startsWith('Failed') ? 'danger' : 'ink3'}>{d.lastAt ? `Last backup ${when(d.lastAt)}. ` : 'No backup yet. '}{d.lastStatus ?? ''}</Text>
            <Button label="Back up to OneDrive now" kind="secondary" busy={busy === 'run'} onPress={() => void run('run', async () => { try { await api('/api/backups/run', { method: 'POST' }); } finally { refreshAll(); } })} />
            <Button label="Disconnect OneDrive" kind="danger" onPress={() => ask('Disconnect OneDrive?', 'Scheduled backups stop. Files already in OneDrive stay there.', 'Disconnect', async () => { await api('/api/backups', { method: 'PATCH', json: { disconnect: true } }); refreshAll(); })} />
          </>}
        </Card>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ companies
const COUNTRIES = ['Australia', 'India', 'New Zealand', 'United Kingdom', 'United States', 'Canada', 'Singapore', 'United Arab Emirates'].map((x) => ({ id: x, name: x }));
function Companies({ edit }: AdminProps) {
  const { home, switchCompany } = useSession();
  const [busy, run] = useBusy();
  if (!home) return null;
  const create = () => edit({
    title: 'Create a company', fields: 'name country', labels: { name: 'Company name' }, choices: { country: COUNTRIES }, values: { country: home.company.country ?? 'Australia' }, label: 'Create company', path: '/api/companies',
    hint: `You’ll be its owner, with the same sign-in. It gets the same plan, user limit and licence end date as ${home.company.name}. Country sets its currency, phone code and time zone.`,
  });
  return (
    <>
      <Text v="small" tone="ink2">Each company has its own employees, leads, messages, files and settings. Nothing is shared between them.</Text>
      {home.companies.map((co) => (
        <Card key={co.id} style={{ gap: 6 }}>
          <Head icon="building" title={co.name} sub={[co.role, co.id === home.company.id ? 'open now' : co.blocked ? 'licence not active' : ''].filter(Boolean).join(' · ')} />
          {co.id !== home.company.id && !co.blocked && <Button label="Open" kind="secondary" size="sm" busy={busy === String(co.id)} onPress={() => void run(String(co.id), () => switchCompany(co.id))} />}
        </Card>
      ))}
      <Button label="Create a company" icon="add" onPress={create} />
    </>
  );
}
