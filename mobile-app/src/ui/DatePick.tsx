// Picking a date with one tap (Today, Tomorrow, Next week…) or from a small month calendar,
// plus an optional time. The same on iPhone, Android and web.
import { useState } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import { addDays, dayLabel, ymd } from '@/lib/format';
import { Icon } from './Icon';
import { Chip, ChipRow, Text, tap } from './kit';
import { Clock } from './Clock';
import { radius, useTheme } from './theme';

const nextMonday = () => { const d = new Date(); return addDays(d, ((8 - d.getDay()) % 7) || 7); };

export function DatePick({ value, onChange, allowClear = true, label = 'Date' }: { value: string | null; onChange: (v: string | null) => void; allowClear?: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const t = new Date();
  const quick: [string, string][] = [[ymd(t), 'Today'], [ymd(addDays(t, 1)), 'Tomorrow'], [ymd(addDays(t, 3)), 'In 3 days'], [ymd(nextMonday()), 'Next Monday'], [ymd(addDays(t, 7)), 'In a week']];
  const isQuick = quick.some(([d]) => d === value);
  return (
    <View style={{ gap: 8 }}>
      <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>{label}{value ? ` · ${dayLabel(value)}` : ''}</Text>
      <ChipRow>
        {quick.map(([d, l]) => <Chip key={l} label={l} on={value === d} onPress={() => onChange(d)} />)}
        <Chip label={value && !isQuick ? dayLabel(value) : 'Pick a date'} icon="calendar" on={!!value && !isQuick} onPress={() => setOpen((o) => !o)} />
        {allowClear && value && <Chip label="No date" onPress={() => onChange(null)} />}
      </ChipRow>
      {open && <Month value={value} onPick={(d) => { onChange(d); setOpen(false); }} />}
    </View>
  );
}

/** Twelve months of one year, with arrows for the year. Values are YYYY-MM. */
export function MonthGrid({ value, onPick }: { value: string | null; onPick: (month: string) => void }) {
  const { c } = useTheme();
  const [year, setYear] = useState(() => Number(value?.slice(0, 4)) || new Date().getFullYear());
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 12, borderWidth: 1, borderColor: c.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous year" hitSlop={10} onPress={() => setYear(year - 1)}><Icon name="back" size={18} color={c.ink2} /></Pressable>
        <Text v="strong">{year}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next year" hitSlop={10} onPress={() => setYear(year + 1)}><Icon name="chevron" size={18} color={c.ink2} /></Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 12 }, (_, i) => {
          const k = `${year}-${String(i + 1).padStart(2, '0')}`, on = k === value;
          return (
            <Pressable key={k} onPress={() => { tap(); onPick(k); }} accessibilityRole="button" accessibilityLabel={new Date(year, i, 15).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} accessibilityState={{ selected: on }}
              style={{ width: '25%', height: 46, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: on ? c.brand : 'transparent' }}>
                <Text v="body" tone={on ? 'onBrand' : 'ink'} style={{ fontWeight: on ? '700' : '500' }}>{new Date(year, i, 15).toLocaleDateString(undefined, { month: 'short' })}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Month({ value, onPick, marks, onMonth }: { value: string | null; onPick: (d: string) => void; marks?: Record<string, string[]>; onMonth?: (first: Date) => void }) {
  const { c } = useTheme();
  const [cursor, setCursorRaw] = useState(() => { const d = value ? new Date(value + 'T12:00:00') : new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const setCursor = (d: Date) => { setCursorRaw(d); onMonth?.(d); };
  const [byYear, setByYear] = useState(false);
  const first = new Date(cursor); const offset = (first.getDay() + 6) % 7; // Monday first
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i - offset));
  const todayK = ymd(new Date());
  if (byYear) return <MonthGrid value={ymd(cursor).slice(0, 7)} onPick={(m) => { setCursor(new Date(`${m}-01T00:00:00`)); setByYear(false); }} />;
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 12, borderWidth: 1, borderColor: c.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <Pressable accessibilityLabel="Previous month" hitSlop={10} onPress={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}><Icon name="back" size={18} color={c.ink2} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityHint="Jump to another month or year" hitSlop={10} onPress={() => { tap(); setByYear(true); }}><Text v="strong">{cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text></Pressable>
        <Pressable accessibilityLabel="Next month" hitSlop={10} onPress={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}><Icon name="chevron" size={18} color={c.ink2} /></Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <RNText key={i} style={{ flex: 1, textAlign: 'center', color: c.ink3, fontSize: 12, fontWeight: '600' }}>{d}</RNText>)}</View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {days.map((d) => {
          const k = ymd(d), on = k === value, inMonth = d.getMonth() === cursor.getMonth(), dots = marks?.[k];
          return (
            <Pressable key={k} accessibilityLabel={dayLabel(k)} onPress={() => { tap(); onPick(k); }} style={{ width: `${100 / 7}%`, height: 42, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.brand : 'transparent', borderWidth: k === todayK && !on ? 1.5 : 0, borderColor: c.brand }}>
                <RNText style={{ fontSize: 15, fontWeight: on || k === todayK ? '700' : '500', color: on ? c.onBrand : inMonth ? c.ink : c.ink3 }}>{d.getDate()}</RNText>
              </View>
              {!!dots?.length && <View style={{ position: 'absolute', bottom: 2, flexDirection: 'row', gap: 2 }}>{dots.slice(0, 3).map((col, i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: on ? c.brand : col }} />)}</View>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A follow-up date and time as an ISO timestamp. */
export function WhenPick({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const d = value ? new Date(value) : null;
  const day = d ? ymd(d) : null;
  const hm = d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '10:00';
  const [other, setOther] = useState(false);
  const set = (dayK: string | null, h = hm) => onChange(dayK ? new Date(`${dayK}T${h}:00`).toISOString() : null);
  const times: [string, string][] = [['09:00', '9 am'], ['11:00', '11 am'], ['13:00', '1 pm'], ['15:00', '3 pm'], ['17:00', '5 pm'], ['19:00', '7 pm']];
  return (
    <View style={{ gap: 12 }}>
      <DatePick value={day} onChange={(v) => set(v)} label="Follow up on" />
      {day && (
        <View style={{ gap: 8 }}>
          <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>At</Text>
          <ChipRow>{times.map(([v, l]) => <Chip key={v} label={l} on={hm === v} onPress={() => { set(day, v); setOther(false); }} />)}<Chip label={times.some(([v]) => v === hm) ? 'Other time' : d!.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} icon="clock" on={!times.some(([v]) => v === hm)} onPress={() => setOther((o) => !o)} /></ChipRow>
          {other && <Clock value={hm} onChange={(v) => set(day, v)} />}
        </View>
      )}
    </View>
  );
}
