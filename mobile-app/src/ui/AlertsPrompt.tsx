import { View } from 'react-native';
import { usePush } from '@/lib/push';
import { Button, Card, Text } from './kit';

/** Asks once, on Home, before the phone's own question. Afterwards it's in More. */
export function AlertsPrompt() {
  const { permission, prefs, turnOn, change } = usePush();
  if (permission !== 'ask' || !prefs || prefs.asked || prefs.off) return null;
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text v="h2">Get reminders on this phone</Text>
        <Text v="small" tone="ink2">Follow-ups, meetings, new tasks and messages, even when Zentra is closed.</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Turn on" size="sm" onPress={() => void turnOn().catch(() => {})} />
        <Button label="Not now" size="sm" kind="ghost" onPress={() => change({ asked: true })} />
      </View>
    </Card>
  );
}
