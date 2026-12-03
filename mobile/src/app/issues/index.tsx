import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { api } from '@/lib/api';
import { ago } from '@/lib/format';
import type { IssueProjects } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Button, Card, Divider, Empty, ErrorNote, Loading, Row, Screen, Section, Text, tap } from '@/ui/kit';
import { alpha, useTheme } from '@/ui/theme';

/** Projects with issues: this company's own, and ones people shared with you from Zentra or Taskboard. */
export default function IssuesHome() {
  const { c } = useTheme();
  const { data, error, loading, refreshing, pull } = useApi<IssueProjects>('/api/issues');
  const [busy, setBusy] = useState('');

  const respond = async (key: string, accept: boolean) => {
    setBusy(key);
    try { await api('/api/issues/respond', { json: { key, accept } }); tap(accept ? 'success' : 'light'); await pull(); if (accept) router.push(`/issues/${encodeURIComponent(key)}`); }
    catch (e) { Alert.alert('Not saved', (e as Error).message); }
    setBusy('');
  };

  if (loading && !data) return <Loading />;
  const own = data?.own ?? [];
  const requests = (data?.shared ?? []).filter((s) => s.status === 'pending');
  const shared = (data?.shared ?? []).filter((s) => s.status === 'accepted');
  const open = (key: string) => router.push(`/issues/${encodeURIComponent(key)}`);

  return (
    <Screen onRefresh={pull} refreshing={refreshing}>
      {!!error && <ErrorNote text={error} onRetry={pull} />}
      {!!data?.remoteError && <ErrorNote text={`Couldn’t reach Taskboard just now: ${data.remoteError}`} />}

      {requests.length > 0 && (
        <Section title="Waiting for you">
          {requests.map((r) => (
            <Card key={r.key} style={{ gap: 12, borderWidth: 1, borderColor: alpha(c.brand, 0.35) }}>
              <View style={{ gap: 2 }}>
                <Text v="strong">{r.invitedBy} shared “{r.project}” with you</Text>
                <Text v="small" tone="ink3">{r.company} · {r.app} · {ago(r.at)}</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button label="Accept" icon="check" size="sm" busy={busy === r.key} onPress={() => respond(r.key, true)} style={{ flex: 1 }} />
                <Button label="Decline" kind="ghost" size="sm" onPress={() => respond(r.key, false)} style={{ flex: 1 }} />
              </View>
            </Card>
          ))}
        </Section>
      )}

      {data?.canIssues && (
        <Section title="Our projects">
          {own.length ? (
            <Card pad={false}>
              {own.map((p, i) => (
                <View key={p.id}>
                  {i > 0 && <Divider inset={64} />}
                  <Row icon="folder" title={p.code ? `${p.code} · ${p.name}` : p.name} sub={p.open ? `${p.open} open issue${p.open === 1 ? '' : 's'}` : 'No open issues'}
                    onPress={() => open(`p:${p.id}`)} right={p.open ? <Text v="strong" tone="brand">{p.open}</Text> : undefined} />
                </View>
              ))}
            </Card>
          ) : <Card><Text v="small" tone="ink3">No projects yet. Add projects on the Zentra website (Planner → Projects) to track their issues here.</Text></Card>}
        </Section>
      )}

      <Section title="Shared with you">
        {shared.length ? (
          <Card pad={false}>
            {shared.map((s, i) => (
              <View key={s.key}>
                {i > 0 && <Divider inset={64} />}
                <Row icon="folder" iconColor={s.app === 'Taskboard' ? '#0EA5E9' : '#A855F7'} title={s.code ? `${s.code} · ${s.project}` : s.project} sub={`${s.company} · from ${s.invitedBy}${s.app === 'Taskboard' ? ' · Taskboard' : ''}`} onPress={() => open(s.key)} />
              </View>
            ))}
          </Card>
        ) : <Empty icon="bug" title="Nothing shared yet" body="When someone shares a project’s issues with your email, the request shows up here." />}
      </Section>
    </Screen>
  );
}
