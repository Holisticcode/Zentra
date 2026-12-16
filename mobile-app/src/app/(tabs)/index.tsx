import { router, useFocusEffect } from 'expo-router';
import { Linking, Platform, Pressable, View } from 'react-native';
import { useCallback, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { greeting } from '@/lib/format';
import { useSession } from '@/lib/session';
import { AlertsPrompt } from '@/ui/AlertsPrompt';
import { Icon, type IconName } from '@/ui/Icon';
import { Card, Divider, Empty, ErrorNote, Loading, Screen, Section, Text, tap } from '@/ui/kit';
import { AgendaRow, LeadRow } from '@/ui/rows';
import { TimerBar } from '@/ui/TimerBar';
import { alpha, radius, space, useTheme } from '@/ui/theme';

export default function HomeTab() {
  const { c } = useTheme();
  const { home, refresh, can } = useSession();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const pull = async () => { setRefreshing(true); try { await refresh(); setError(''); } catch (e) { setError((e as Error).message); } setRefreshing(false); };
  // Fresh numbers every time you come back to Home.
  useFocusEffect(useCallback(() => { refresh().then(() => setError('')).catch((e) => setError((e as Error).message)); }, [refresh]));

  if (!home) return error ? <Screen style={{ paddingTop: insets.top + 24 }}><ErrorNote text={error} onRetry={pull} /></Screen> : <Loading label="Opening Zentra…" />;
  const k = home.counts;
  const first = home.me.name.split(' ')[0];
  const stageColor = (s: string) => home.stages.find((x) => x.key === s)?.color ?? c.ink3;

  return (
    <Screen onRefresh={pull} refreshing={refreshing} style={{ paddingTop: insets.top + 8 }} contentInsetAdjustmentBehavior="never">
      {/* Company and notifications */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable onPress={() => home.companies.length > 1 && router.push('/companies')} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityRole="button" accessibilityLabel={`Company: ${home.company.name}`}>
          <Text v="strong" tone="ink2" numberOfLines={1} style={{ flexShrink: 1 }}>{home.company.name}</Text>
          {home.companies.length > 1 && <Icon name="swap" size={13} color={c.ink3} />}
        </Pressable>
        <Pressable onPress={() => router.push('/notifications')} accessibilityLabel={`Notifications${k.unread ? `, ${k.unread} unread` : ''}`} hitSlop={8}
          style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="bell" size={19} color={c.ink2} />
          {k.unread > 0 && <View style={{ position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: c.danger, borderWidth: 2, borderColor: c.surface }} />}
        </Pressable>
      </View>
      <Text v="hero">{greeting()}, {first}</Text>

      {/* Licence payment due (yellow) or overdue (red), the same as the website's top banner. */}
      {home.licence && (home.licence.payment === 'due' || home.licence.payment === 'overdue') && <PayBar l={home.licence} />}

      <AlertsPrompt />

      {can('tasks') && <TimerBar />}

      {/* Your day: the numbers that need action, each one opens the list behind it. */}
      <View style={{ backgroundColor: c.brand, borderRadius: radius.xl, padding: space.lg, gap: space.md, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', width: 240, height: 240, borderRadius: 120, backgroundColor: alpha('#FFFFFF', 0.08), top: -110, right: -70 }} />
        <Text v="strong" tone="onBrand" style={{ opacity: 0.9 }}>Your day</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {can('leads') && <Stat n={k.followupsToday ?? 0} label="Follow-ups today" icon="alarm" onPress={() => router.push({ pathname: '/leads', params: { followup: 'today' } })} />}
          {can('leads') && <Stat n={k.followupsOverdue ?? 0} label="Overdue follow-ups" icon="warning" alert={!!k.followupsOverdue} onPress={() => router.push({ pathname: '/leads', params: { followup: 'overdue' } })} />}
          {can('tasks') && <Stat n={k.tasksToday + k.tasksOverdue} label={k.tasksOverdue ? `Tasks due (${k.tasksOverdue} late)` : 'Tasks due today'} icon="tasks" alert={!!k.tasksOverdue} onPress={() => router.push('/tasks')} />}
          {can('leads') && <Stat n={k.newToday ?? 0} label="New leads today" icon="bolt" onPress={() => router.push({ pathname: '/leads', params: { created: 'today' } })} />}
        </View>
      </View>

      {/* Quick actions */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {can('leads') && <Quick icon="personAdd" label="Add lead" onPress={() => router.push('/lead/new')} />}
        {can('tasks') && <Quick icon="taskAdd" label="Add task" onPress={() => router.push('/task/new')} />}
        {can('todo') && <Quick icon="list" label="To-do" onPress={() => router.push('/todo')} />}
        {can('leads') && k.uncalled ? <Quick icon="call" label={`${k.uncalled} to call`} onPress={() => router.push({ pathname: '/leads', params: { followup: 'uncalled' } })} /> : null}
      </View>

      {can('calendar') && (
        <Section title="Today" action={{ label: 'Calendar', onPress: () => router.push('/calendar') }}>
          <Card pad={false}>
            {home.agenda.length ? home.agenda.map((a, i) => <View key={a.id}>{i > 0 && <Divider inset={72} />}<AgendaRow a={a} /></View>)
              : <Empty icon="today" title="A clear day" body="No meetings, follow-ups or tasks due today." />}
          </Card>
        </Section>
      )}

      {can('leads') && home.recentLeads.length > 0 && (
        <Section title="Latest leads" action={{ label: 'All leads', onPress: () => router.push('/leads') }}>
          <Card pad={false}>
            {home.recentLeads.map((l, i) => <View key={l.id}>{i > 0 && <Divider inset={70} />}<LeadRow l={l} color={stageColor(l.stage)} /></View>)}
          </Card>
        </Section>
      )}
    </Screen>
  );
}

function Stat({ n, label, icon, onPress, alert }: { n: number; label: string; icon: IconName; onPress: () => void; alert?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={`${n} ${label}`}
      style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, backgroundColor: alpha('#FFFFFF', pressed ? 0.24 : 0.16), borderRadius: radius.lg, padding: 14, gap: 6 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text v="num" tone="onBrand">{n}</Text>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: alert ? '#FF6B6B' : alpha('#FFFFFF', 0.22), alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={15} color={alert ? '#fff' : c.onBrand} />
        </View>
      </View>
      <Text v="caption" tone="onBrand" style={{ opacity: 0.9 }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function Quick({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flex: 1, backgroundColor: c.surface, borderRadius: radius.lg, paddingVertical: 14, alignItems: 'center', gap: 8, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={19} color={c.brand} /></View>
      <Text v="caption" tone="ink2" numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function PayBar({ l }: { l: NonNullable<import('@/lib/types').Home['licence']> }) {
  const { c } = useTheme();
  const due = l.payment === 'due';
  const days = (n: number) => n + (n === 1 ? ' day' : ' days');
  // Apple doesn't let an iPhone app send people to a payment page outside the App Store.
  const pay = Platform.OS !== 'ios';
  const text = !pay
    ? `Your company’s Zentra licence ${due ? (l.daysLeft === 0 ? 'ends today' : 'ends in ' + days(l.daysLeft)) : 'has ended, and Zentra stops in ' + days(l.graceLeft)} (${l.validUntil}).`
    : due
    ? `Your Zentra payment ${l.daysLeft === 0 ? 'is due today' : 'is due in ' + days(l.daysLeft)} (${l.validUntil}). Please make the payment to keep your services running.`
    : `Your payment time is over. Make the payment to continue the services. Zentra will stop in ${days(l.graceLeft)}.`;
  const bg = due ? '#FBBF24' : c.danger, ink = due ? '#451A03' : '#FFFFFF';
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: bg, borderRadius: radius.lg, padding: space.md, gap: 10 }}>
      <Text v="strong" style={{ color: ink }}>{text}</Text>
      {pay && <Pressable onPress={() => { tap('medium'); void Linking.openURL(l.payUrl); }} accessibilityRole="button" accessibilityLabel="Pay now"
        style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }}>
        <Text v="strong" style={{ color: '#0F172A' }}>Pay now</Text>
      </Pressable>}
    </View>
  );
}
