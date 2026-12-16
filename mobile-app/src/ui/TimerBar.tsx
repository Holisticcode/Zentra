import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { api } from '@/lib/api';
import { usePresence } from '@/lib/presence';
import { Icon } from './Icon';
import { Button, Card, Text, tap } from './kit';
import { alpha, useTheme } from './theme';

const two = (n: number) => String(n).padStart(2, '0');

/** Your running task clock: opens the task, or stops it. Nothing when no timer is running. */
export function TimerBar() {
  const { c } = useTheme();
  const { timer, refresh } = usePresence();
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const running = !!timer;
  useEffect(() => { if (!running) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [running]);
  if (!timer) return null;
  const sec = Math.max(0, Math.floor((now - new Date(timer.startedAt).getTime()) / 1000));
  const stop = async () => {
    setBusy(true);
    try { await api(`/api/tasks/${timer.taskId}/timer`, { json: { action: 'stop' } }); tap('medium'); refresh(); }
    catch (e) { Alert.alert('Timer', (e as Error).message); }
    setBusy(false);
  };
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Pressable onPress={() => { tap(); router.push(`/task/${timer.taskId}`); }} accessibilityRole="button" accessibilityLabel={`Timer running on ${timer.title}. Open task`}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: alpha(c.ok, 0.14), alignItems: 'center', justifyContent: 'center' }}><Icon name="clock" size={19} color={c.ok} /></View>
        <View style={{ flex: 1 }}>
          <Text v="strong" style={{ fontVariant: ['tabular-nums'] }}>{Math.floor(sec / 3600)}:{two(Math.floor((sec % 3600) / 60))}:{two(sec % 60)}</Text>
          <Text v="small" tone="ink2" numberOfLines={1}>{timer.title}</Text>
        </View>
      </Pressable>
      <Button label="Stop" size="sm" kind="secondary" busy={busy} onPress={() => void stop()} />
    </Card>
  );
}
