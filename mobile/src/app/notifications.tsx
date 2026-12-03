import { router, Stack } from 'expo-router';
import { Pressable, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { absolute, api } from '@/lib/api';
import { ago } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { Notification } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Icon, type IconName } from '@/ui/Icon';
import { Card, Divider, Empty, ErrorNote, Loading, Screen, Text, tap } from '@/ui/kit';
import { alpha, useTheme } from '@/ui/theme';

const KIND: Record<string, [IconName, string]> = {
  task: ['tasks', '#10B981'], lead: ['leads', '#6366F1'], todo: ['list', '#0EA5E9'], event: ['event', '#F59E0B'], issue: ['bug', '#E5484D'], follow_up: ['alarm', '#F59E0B'],
};

/** Website links inside notifications, turned into the matching app screen. */
function openLink(link: string | null) {
  if (!link) return;
  const u = new URL(link, 'https://x');
  const task = u.searchParams.get('task');
  if (u.pathname.startsWith('/tasks') && task) return router.push(`/task/${task}`);
  if (u.pathname.startsWith('/tasks')) return router.push('/tasks');
  const lead = u.pathname.match(/^\/(?:leads|contacts)\/([\w-]+)/)?.[1] ?? u.searchParams.get('lead') ?? u.searchParams.get('contact');
  if (lead) return router.push(`/lead/${lead}`);
  if (u.pathname.startsWith('/leads') || u.pathname.startsWith('/contacts')) return router.push('/leads');
  if (u.pathname.startsWith('/issues')) { const p = u.searchParams.get('p'); return router.push(p ? `/issues/${encodeURIComponent(p)}` : '/issues'); }
  if (u.pathname.startsWith('/todo')) return router.push('/todo');
  if (u.pathname.startsWith('/calendar')) return router.push('/calendar');
  // Anything the app doesn't have yet (planner, messages…) opens on the website.
  void WebBrowser.openBrowserAsync(absolute(link));
}

export default function Notifications() {
  const { c } = useTheme();
  const { refresh } = useSession();
  const { data, setData, error, loading, refreshing, pull } = useApi<Notification[]>('/api/notifications');
  const unread = (data ?? []).filter((n) => !n.readAt).length;

  const readAll = async () => {
    tap();
    setData((d) => d && d.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
    await api('/api/notifications', { json: { all: true } }).catch(() => {});
    void refresh();
  };
  const open = (n: Notification) => {
    tap();
    if (!n.readAt) {
      setData((d) => d && d.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
      api('/api/notifications', { json: { ids: [n.id] } }).then(() => refresh()).catch(() => {});
    }
    openLink(n.link);
  };

  if (loading && !data) return <Loading />;
  return (
    <>
      <Stack.Screen options={{
        headerRight: () => unread ? <Pressable onPress={readAll} hitSlop={10}><Text v="small" tone="brand" style={{ fontWeight: '700' }}>Mark all read</Text></Pressable> : null,
      }} />
      <Screen onRefresh={pull} refreshing={refreshing}>
        {!!error && <ErrorNote text={error} onRetry={pull} />}
        {data && !data.length ? <Empty icon="bell" title="You’re all caught up" body="New leads, assigned tasks and replies show up here." /> : (
          <Card pad={false}>
            {(data ?? []).map((n, i) => {
              const [icon, color] = KIND[n.kind] ?? ['bell', c.brand];
              return (
                <View key={n.id}>
                  {i > 0 && <Divider inset={64} />}
                  <Pressable onPress={() => open(n)} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, padding: 14, backgroundColor: pressed ? c.surface2 : n.readAt ? 'transparent' : alpha(c.brand, 0.05) })}>
                    <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: alpha(color, 0.14), alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={18} color={color} /></View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text v={n.readAt ? 'small' : 'strong'} style={n.readAt ? undefined : { fontSize: 14 }}>{n.title}</Text>
                      {!!n.body && <Text v="small" tone="ink2" numberOfLines={2}>{n.body}</Text>}
                      <Text v="caption" tone="ink3">{ago(n.createdAt)}</Text>
                    </View>
                    {!n.readAt && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.brand, marginTop: 6 }} />}
                  </Pressable>
                </View>
              );
            })}
          </Card>
        )}
      </Screen>
    </>
  );
}
