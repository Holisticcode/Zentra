import { Linking } from 'react-native';
import { usePush } from '@/lib/push';
import { useSession } from '@/lib/session';
import { Toggle } from '@/ui/admin/common';
import { Button, Card, Divider, Loading, Screen, Text } from '@/ui/kit';

const PROBLEM = {
  build: 'This phone couldn’t be set up for notifications. Check your connection and that the app is up to date.',
  server: 'Your Zentra server isn’t set up to send phone notifications yet. Ask whoever runs it.',
  offline: 'Zentra couldn’t be reached to finish setting this up. It tries again when you reopen the app.',
};

export default function Alerts() {
  const { permission, prefs, problem, turnOn, change } = usePush();
  const { home } = useSession();
  if (!prefs || permission === 'unknown') return <Loading />;
  const on = permission === 'allowed' && !prefs.off;
  return (
    <Screen>
      <Card style={{ gap: 10 }}>
        <Toggle label="Notifications on this phone" value={on} onChange={(v) => (v ? void turnOn().catch(() => {}) : change({ off: true }))} />
        {on && <><Divider /><Toggle label="Chat messages" value={!prefs.quietChat} onChange={(v) => change({ quietChat: !v })} /></>}
      </Card>
      {permission === 'blocked' && (
        <Card style={{ gap: 10 }}>
          <Text v="small" tone="ink2">Notifications for Zentra are off in your phone’s settings.</Text>
          <Button label="Open settings" kind="secondary" size="sm" onPress={() => void Linking.openSettings()} />
        </Card>
      )}
      {!!problem && <Text v="small" tone="danger">{PROBLEM[problem]}</Text>}
      <Text v="small" tone="ink3">
        {`Follow-ups, meetings, tasks, issues and mentions${home ? ` from ${home.company.name}` : ''}.${home && home.companies.length > 1 ? ' You get them from the company you have open.' : ''} People near your phone can read them on the lock screen unless you hide previews in its settings.`}
      </Text>
    </Screen>
  );
}
