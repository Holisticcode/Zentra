import { Pressable, View } from 'react-native';
import { Chip, Segmented, Text, tap } from './kit';
import { radius, useTheme } from './theme';

const two = (n: number) => String(n).padStart(2, '0');

/** Hour and minutes by tapping. Minutes go in fives, with single steps for anything between. */
export function Clock({ value, onChange }: { value: string | null; onChange: (v: string) => void }) {
  const { c } = useTheme();
  const [h, m] = (value ?? '09:00').split(':').map(Number);
  const pm = h >= 12;
  const set = (hour: number, min: number) => onChange(`${two(hour)}:${two(min)}`);
  const step = (by: number) => { const t = (h * 60 + m + by + 1440) % 1440; set(Math.floor(t / 60), t % 60); };
  const cell = (key: string, text: string, label: string, on: boolean, press: () => void) => (
    <Pressable key={key} onPress={() => { tap(); press(); }} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }}
      style={{ width: `${100 / 6}%`, height: 42, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ minWidth: 38, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.brand : 'transparent' }}>
        <Text v="body" tone={on ? 'onBrand' : 'ink'} style={{ fontWeight: on ? '700' : '500' }}>{text}</Text>
      </View>
    </Pressable>
  );
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 12, gap: 8, borderWidth: 1, borderColor: c.line }}>
      <Segmented value={pm ? 'pm' : 'am'} onChange={(v) => set((h % 12) + (v === 'pm' ? 12 : 0), m)} options={[['am', 'am'], ['pm', 'pm']]} />
      <Text v="caption" tone="ink3">Hour</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 12 }, (_, i) => cell(`h${i}`, String(i || 12), `${i || 12} ${pm ? 'pm' : 'am'}`, !!value && h % 12 === i, () => set(i + (pm ? 12 : 0), value ? m : 0)))}
      </View>
      <Text v="caption" tone="ink3">Minutes</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 12 }, (_, i) => cell(`m${i}`, two(i * 5), `${i * 5} minutes past`, !!value && m === i * 5, () => set(h, i * 5)))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}><Chip label="−1 min" onPress={() => step(-1)} /><Chip label="+1 min" onPress={() => step(1)} /></View>
    </View>
  );
}
