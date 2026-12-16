import { router } from 'expo-router';
import { Share } from 'react-native';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { siteConfig } from '@/lib/website';
import { Button, Card, ErrorNote, Row, Section, Text } from '../kit';
import { ask, fail, pickValues, Toggle, useBusy, type AdminProps, type Config } from './common';

const FORMS: Record<string, { title: string; fields: string; labels: Record<string, string> }[]> = {
  meta: [
    { title: 'Meta: receive leads', fields: 'metaVerifyToken metaAppSecret:secret metaPageAccessToken:secret', labels: { metaVerifyToken: 'Verify token', metaAppSecret: 'App secret', metaPageAccessToken: 'Page access token (leads_retrieval)' } },
    { title: 'Meta: send results back', fields: 'metaDatasetId metaCapiToken:secret metaTestEventCode metaApiVersion', labels: { metaDatasetId: 'Dataset (pixel) ID', metaCapiToken: 'Conversions API token', metaTestEventCode: 'Test event code (optional)', metaApiVersion: 'API version' } },
  ],
  google: [
    { title: 'Google: receive leads', fields: 'googleWebhookKey', labels: { googleWebhookKey: 'Webhook key' } },
    { title: 'Google: send results back', fields: 'googleCustomerId googleLoginCustomerId googleDeveloperToken:secret googleClientId googleClientSecret:secret googleRefreshToken:secret googleApiVersion',
      labels: { googleCustomerId: 'Customer ID', googleLoginCustomerId: 'Manager (MCC) ID', googleDeveloperToken: 'Developer token', googleClientId: 'OAuth client ID', googleClientSecret: 'OAuth client secret', googleRefreshToken: 'Refresh token', googleApiVersion: 'API version' } },
  ],
};
const HINT = 'Saved secrets show as dots. Leave them as they are to keep them, or clear the box and type a new one.';

export function Integrations({ d, edit, refreshAll }: AdminProps) {
  const { home } = useSession();
  const { data: cfg, error, reload } = useApi<Config>('config', '', siteConfig);
  const [busy, run] = useBusy();
  if (error) return <ErrorNote text={error} onRetry={reload} />;
  if (!d || !cfg) return null;
  const hooks = cfg.hooks;
  const save = (json: object) => api('/api/settings', { method: 'PATCH', json }).then(refreshAll);
  const rules: Record<string, { meta?: string; google?: string }> = d.syncRules ?? {};

  return (
    <>
      {(['meta', 'google'] as const).map((p) => {
        const name = p === 'meta' ? 'Meta' : 'Google', on = `${p}Enabled`, tokenKey = p === 'meta' ? 'metaVerifyToken' : 'googleWebhookKey';
        return (
          <Section key={p} title={p === 'meta' ? 'Meta lead ads' : 'Google Ads lead forms'}>
            <Card style={{ gap: 12 }}>
              <Toggle label={`${name} on`} value={!!d[on]} disabled={!!busy} onChange={(v) => void run(p, () => save({ [on]: v }))} />
              {hooks ? <><Text v="caption" tone="ink3">Webhook address to paste into {name}</Text>
              <Text v="small" selectable>{hooks[p]}</Text>
              <Button label="Share address" kind="secondary" size="sm" onPress={() => void Share.share({ message: hooks[p] }).catch(fail)} /></> : <Text v="caption" tone="ink3">Copy the webhook address from the Integrations page on the website.</Text>}
              {FORMS[p].map((f) => <Button key={f.title} label={f.title} kind="secondary" onPress={() => edit({ title: f.title, fields: f.fields, labels: f.labels, hint: f.fields.includes(':secret') ? HINT : undefined, values: pickValues(d, f.fields), path: '/api/settings', method: 'PATCH' })} />)}
              {hooks && <Button label={`Generate a new ${p === 'meta' ? 'verify token' : 'key'}`} kind="secondary" onPress={() => edit({
                title: `New ${name} ${p === 'meta' ? 'verify token' : 'key'}`, fields: tokenKey, labels: FORMS[p][0].labels, values: { [tokenKey]: hooks.newToken }, path: '/api/settings', method: 'PATCH',
                hint: `After saving, paste the same value into ${name}. The old one stops working.`, after: () => void reload(),
              })} />}
              <Button label={`Create a test ${name} lead`} kind="ghost" onPress={() => ask(`Create a test ${name} lead?`, 'A sample lead is added to this company’s real lead list.', 'Create', async () => {
                const r = await api<{ id: string }>('/api/webhooks/test', { json: { platform: p } });
                router.push(`/lead/${r.id}`);
              }, false)} />
            </Card>
          </Section>
        );
      })}
      <Section title="What gets reported back">
        <Text v="small" tone="ink2">When a lead reaches one of these stages, the event is sent to the platform it came from. Empty means nothing is sent.</Text>
        <Card pad={false}>
          {(home?.stages ?? []).filter((s) => s.key !== 'New').map((s) => (
            <Row key={s.key} title={s.key} sub={[rules[s.key]?.meta && `Meta: ${rules[s.key].meta}`, rules[s.key]?.google && `Google: ${rules[s.key].google}`].filter(Boolean).join(' · ') || 'Not reported'}
              onPress={() => edit({ title: `Report “${s.key}”`, fields: 'meta google', labels: { meta: 'Meta event name', google: 'Google conversion action ID' }, values: { meta: rules[s.key]?.meta ?? '', google: rules[s.key]?.google ?? '' },
                submit: (v) => api('/api/settings', { method: 'PATCH', json: { syncRules: { ...rules, [s.key]: { meta: String(v.meta).trim(), google: String(v.google).replace(/\D/g, '') } } } }) })} />
          ))}
        </Card>
      </Section>
      <Text v="small" tone="ink3">Google Drive is connected on the website, because Google’s sign-in needs your browser session there.</Text>
    </>
  );
}
