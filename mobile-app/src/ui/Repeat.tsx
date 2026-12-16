import { View } from 'react-native';
import { dayLabel } from '@/lib/format';
import { DayField } from './DateFields';
import { Button, Chip, ChipRow, Text } from './kit';

export type RepeatValue = { repeatUnit: string | null; repeatEvery: number; repeatUntil: string | null };
const UNITS: [string | null, string][] = [[null, 'Never'], ['day', 'Daily'], ['weekday', 'Weekdays'], ['week', 'Weekly'], ['month', 'Monthly']];
const NAMES: Record<string, string> = { day: 'day', weekday: 'weekday', week: 'week', month: 'month' };

/** "Every week", "Every 2 months until 8 Dec", or null when it doesn't repeat. */
export function repeatLabel(v: { repeatUnit?: string | null; repeatEvery?: number; repeatUntil?: string | null }) {
  if (!v.repeatUnit) return null;
  const n = v.repeatEvery ?? 1, name = NAMES[v.repeatUnit] ?? v.repeatUnit;
  return `Every ${n > 1 ? `${n} ${name}s` : name}${v.repeatUntil ? ` until ${dayLabel(v.repeatUntil)}` : ''}`;
}

/** How often a task comes back once it's finished. */
export function Repeat({ value: v, onChange }: { value: RepeatValue; onChange: (v: RepeatValue) => void }) {
  const step = (n: number) => onChange({ ...v, repeatEvery: Math.min(365, Math.max(1, v.repeatEvery + n)) });
  return (
    <View style={{ gap: 10 }}>
      <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>Repeats</Text>
      <ChipRow>{UNITS.map(([k, l]) => <Chip key={l} label={l} on={v.repeatUnit === k} onPress={() => onChange({ ...v, repeatUnit: k, repeatEvery: k === v.repeatUnit ? v.repeatEvery : 1 })} />)}</ChipRow>
      {v.repeatUnit && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ flex: 1 }}>{repeatLabel({ ...v, repeatUntil: null })!}</Text>
            <Button label="Less often" size="sm" kind="secondary" onPress={() => step(1)} />
            <Button label="More often" size="sm" kind="secondary" disabled={v.repeatEvery <= 1} onPress={() => step(-1)} />
          </View>
          <DayField label="Stop repeating after" value={v.repeatUntil} onChange={(repeatUntil) => onChange({ ...v, repeatUntil })} />
          <Text v="caption" tone="ink3" style={{ marginLeft: 4 }}>The next one is created when this one is finished.</Text>
        </>
      )}
    </View>
  );
}
