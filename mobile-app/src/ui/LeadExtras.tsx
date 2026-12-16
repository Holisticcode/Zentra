// The parts of a lead that are looked at less often. Each loads only when it is opened.
import { useState, type ReactNode } from 'react';
import { Alert, Linking, Pressable, View } from 'react-native';
import { api } from '@/lib/api';
import { ask } from '@/lib/ask';
import { shareFile, upload } from '@/lib/files';
import { ago, dayTime, duration } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { Lead } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Editor, type Form } from './Editor';
import { Icon, type IconName } from './Icon';
import { Button, Card, Divider, ErrorNote, Pill, Text, tap } from './kit';
import { space, useTheme } from './theme';

function Fold({ icon, title, count, children }: { icon: IconName; title: string; count?: number; children: ReactNode }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => { tap(); setOpen(!open); }} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.lg, minHeight: 52 }}>
        <Icon name={icon} size={18} color={c.brand} /><Text v="strong" style={{ flex: 1 }}>{title}{count ? ` · ${count}` : ''}</Text>
        <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}><Icon name="chevron" size={13} color={c.ink3} /></View>
      </Pressable>
      {open && <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: 12 }}>{children}</View>}
    </View>
  );
}
const fail = (title: string) => (e: unknown) => Alert.alert(title, (e as Error).message);
const None = ({ children }: { children: ReactNode }) => <Text v="small" tone="ink3">{children}</Text>;

export function LeadExtras({ lead, onChanged }: { lead: Lead; onChanged: () => Promise<void> }) {
  const { can } = useSession();
  const { c } = useTheme();
  const emails = lead.emails ?? [], syncs = lead.syncEvents ?? [];
  const [busy, setBusy] = useState('');
  const retry = async (id: string) => {
    setBusy(id);
    try { const r = await api<{ status: string; error?: string }>(`/api/sync/${id}`, { method: 'POST' }); if (r.status !== 'sent') Alert.alert('Still not sent', r.error ?? 'Try again later.'); await onChanged(); }
    catch (e) { fail('Not sent')(e); }
    setBusy('');
  };
  const parts = [
    can('documents') && <Fold key="files" icon="folder" title="Files"><Files id={lead.id} /></Fold>,
    can('calls') && <Fold key="calls" icon="call" title="Recorded calls"><Calls id={lead.id} /></Fold>,
    can('email') && <Fold key="mail" icon="mail" title="Your emails with this lead"><Mail lead={lead} /></Fold>,
    emails.length > 0 && (
      <Fold key="auto" icon="send" title="Automatic emails" count={emails.length}>
        {emails.map((e) => <View key={e.id} style={{ gap: 2 }}><Text v="small" style={{ fontWeight: '600' }}>{e.subject}</Text><Text v="caption" tone="ink3">{e.status === 'preview' ? 'Not sent' : e.status === 'sent' ? 'Sent' : 'Failed'} · {ago(e.createdAt)}</Text>{!!e.error && <Text v="caption" tone="danger">{e.error}</Text>}</View>)}
      </Fold>
    ),
    syncs.length > 0 && (
      <Fold key="sync" icon="swap" title="Sent to ad platform" count={syncs.length}>
        {syncs.map((s) => (
          <View key={s.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={{ flex: 1, gap: 2 }}><Text v="small" style={{ fontWeight: '600' }}>{s.platform === 'meta' ? 'Meta' : 'Google Ads'} · {s.stage}</Text><Text v="caption" tone="ink3">{ago(s.updatedAt)}{s.error ? ` · ${s.error}` : ''}</Text></View>
            <Pill label={s.status === 'skipped' ? 'Waiting' : s.status === 'sent' ? 'Sent' : s.status === 'failed' ? 'Failed' : s.status} color={s.status === 'sent' ? c.ok : s.status === 'failed' ? c.danger : c.warn} />
            {s.status !== 'sent' && <Button label="Retry" size="sm" kind="secondary" busy={busy === s.id} onPress={() => void retry(s.id)} />}
          </View>
        ))}
      </Fold>
    ),
  ].filter(Boolean);
  if (!parts.length) return null;
  return <Card pad={false}>{parts.map((p, i) => <View key={i}>{i > 0 && <Divider inset={space.lg} />}{p}</View>)}</Card>;
}

type Doc = { d: { id: string; name: string; storage: string; webLink: string | null; createdAt: string }; uploader: string | null };
function Files({ id }: { id: string }) {
  const { can } = useSession();
  const { c } = useTheme();
  const { data, error, reload } = useApi<Doc[]>(`/api/documents?contact=${id}`);
  const [busy, setBusy] = useState('');
  const run = async (key: string, title: string, job: () => Promise<unknown>) => { setBusy(key); try { await job(); } catch (e) { fail(title)(e); } setBusy(''); };
  return (
    <>
      {!!error && <ErrorNote text={error} onRetry={reload} />}
      {data?.length === 0 && <None>No files on this lead yet.</None>}
      {data?.map(({ d, uploader }) => (
        <View key={d.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Pressable style={{ flex: 1 }} disabled={!!busy} accessibilityRole="button" accessibilityLabel={`Open or share ${d.name}`} onPress={() => void run(d.id, 'Couldn’t open the file', () => (d.storage === 'drive' && d.webLink ? Linking.openURL(d.webLink) : shareFile(`/api/documents/${d.id}`, d.name)))}>
            <Text v="small" numberOfLines={2} style={{ fontWeight: '600' }}>{d.name}</Text><Text v="caption" tone="ink3">{busy === d.id ? 'Opening…' : [uploader, ago(d.createdAt)].filter(Boolean).join(' · ')}</Text>
          </Pressable>
          {can('documents', 2) && <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${d.name}`} onPress={() => ask(`Remove ${d.name}?`, 'It’s removed for everyone.', 'Remove', () => void run(d.id, 'Not removed', async () => { await api(`/api/documents/${d.id}`, { method: 'DELETE' }); await reload(); }))}><Icon name="close" size={16} color={c.ink3} /></Pressable>}
        </View>
      ))}
      {can('documents', 2) && <Button label="Attach a file" icon="attach" size="sm" kind="secondary" busy={busy === 'add'} onPress={() => void run('add', 'Not attached', async () => { if (await upload('/api/documents', { contactId: id })) await reload(); })} />}
    </>
  );
}

type Call = { c: { id: string; direction: string; startedAt: string; durationSec: number; outcome: string | null; summary: string | null; recordingUrl: string | null }; memberName: string | null };
function Calls({ id }: { id: string }) {
  const { c } = useTheme();
  const { data, error, reload } = useApi<{ rows: Call[] }>(`/api/calls?contact=${id}&from=2000-01-01`);
  return (
    <>
      {!!error && <ErrorNote text={error} onRetry={reload} />}
      {data?.rows.length === 0 && <None>No calls recorded yet.</None>}
      {data?.rows.map(({ c: k, memberName }) => (
        <View key={k.id} style={{ gap: 2 }}>
          <Text v="small" style={{ fontWeight: '600' }}>{k.direction === 'inbound' ? 'They called' : 'Called'}{k.outcome ? ` · ${k.outcome}` : ''}</Text>
          {!!k.summary && <Text v="small" tone="ink2">{k.summary}</Text>}
          <Text v="caption" tone="ink3">{[memberName, dayTime(k.startedAt), k.durationSec ? duration(k.durationSec) : ''].filter(Boolean).join(' · ')}</Text>
          {!!k.recordingUrl && /^https?:\/\//.test(k.recordingUrl) && <Pressable hitSlop={6} accessibilityRole="link" onPress={() => void Linking.openURL(k.recordingUrl!).catch(fail('Couldn’t open'))} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}><Icon name="open" size={12} color={c.brand} /><Text v="caption" tone="brand">Recording</Text></Pressable>}
        </View>
      ))}
    </>
  );
}

type MailRow = { id: string; folder: string; fromAddr: string | null; fromName: string | null; toAddrs: string[]; subject: string | null; sentAt: string | null; snippet: string | null };
function Mail({ lead }: { lead: Lead }) {
  const { data, error, reload } = useApi<{ items: MailRow[]; account: unknown }>(`/api/mail/messages?contact=${lead.id}`);
  const [read, setRead] = useState<{ id: string; textBody: string | null } | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const write = (v: { to: string; subject: string; replyTo?: string }) => setForm({ title: v.replyTo ? 'Reply' : 'New email', fields: 'to:email subject body:long', labels: { body: 'Message' }, values: { body: '', contactId: lead.id, ...v }, path: '/api/mail/send', label: 'Send' });
  if (data && !data.account) return <None>Connect your mailbox under More → Email to send from Zentra and see this lead’s replies here.</None>;
  return (
    <>
      {!!error && <ErrorNote text={error} onRetry={reload} />}
      {data && <Button label={lead.email ? 'Write an email' : 'No email address on this lead'} disabled={!lead.email} icon="mail" size="sm" kind="secondary" onPress={() => write({ to: lead.email!, subject: '' })} />}
      {data?.items.length === 0 && <None>No emails with this lead yet.</None>}
      {data?.items.map((m) => {
        const mine = m.folder === 'Sent';
        return (
          <View key={m.id} style={{ gap: 3 }}>
            <Pressable accessibilityRole="button" onPress={() => { if (read?.id === m.id) setRead(null); else api<{ id: string; textBody: string | null }>(`/api/mail/messages/${m.id}`).then(setRead, fail('Couldn’t open the email')); }}>
              <Text v="small" style={{ fontWeight: '600' }}>{m.subject || 'No subject'}</Text>
              <Text v="caption" tone="ink3">{mine ? 'You' : m.fromName ?? m.fromAddr}{m.sentAt ? ` · ${dayTime(m.sentAt)}` : ''}</Text>
              {read?.id !== m.id && <Text v="small" tone="ink2" numberOfLines={1}>{m.snippet ?? ''}</Text>}
            </Pressable>
            {read?.id === m.id && <><Text v="small" selectable>{read.textBody || m.snippet || ''}</Text><Button label="Reply" size="sm" kind="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => write({ to: (mine ? m.toAddrs.join(', ') : m.fromAddr) ?? '', subject: /^re:/i.test(m.subject ?? '') ? m.subject! : `Re: ${m.subject ?? ''}`, replyTo: m.id })} /></>}
          </View>
        );
      })}
      {form && <Editor form={form} close={() => setForm(null)} refresh={() => void reload()} />}
    </>
  );
}
