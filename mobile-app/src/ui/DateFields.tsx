// Form boxes for a day, a time, both together, or a month. Nothing is typed, so nothing can be mistyped.
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { dayLabel, ymd } from '@/lib/format';
import { Clock } from './Clock';
import { Month, MonthGrid } from './DatePick';
import { Icon, type IconName } from './Icon';
import { Text, tap } from './kit';
import { radius, useTheme } from './theme';

const two = (n: number) => String(n).padStart(2, '0');
const clock = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const clockLabel = (v: string) => { const [h, m] = v.split(':').map(Number); return `${h % 12 || 12}:${two(m)} ${h < 12 ? 'am' : 'pm'}`; };
const monthLabel = (v: string) => new Date(`${v}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v);
const isClock = (v: unknown): v is string => typeof v === 'string' && /^\d\d:\d\d$/.test(v);
const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d$/.test(v);

function Box({ label, text, icon, onPress, open, grow }: { label: string; text: string | null; icon: IconName; onPress: () => void; open: boolean; grow?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={`${label}: ${text ?? 'not set'}`} accessibilityState={{ expanded: open }}
      style={{ flexGrow: grow ? 1 : 0, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1, borderColor: open ? c.brand : c.line, backgroundColor: c.surface }}>
      <Icon name={icon} size={17} color={c.brand} />
      <Text v="body" tone={text ? 'ink' : 'ink3'}>{text ?? 'Not set'}</Text>
    </Pressable>
  );
}
const Labelled = ({ label, onClear, children }: { label: string; onClear?: () => void; children: ReactNode }) => (
  <View style={{ gap: 6 }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
      <Text v="caption" tone="ink2">{label}</Text>
      {onClear && <Pressable onPress={onClear} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Clear ${label}`}><Text v="caption" tone="brand">Clear</Text></Pressable>}
    </View>
    {children}
  </View>
);
type Props = { label: string; value: unknown; onChange: (v: string | null) => void; required?: boolean };

export function DayField({ label, value, onChange, required }: Props) {
  const [open, setOpen] = useState(false);
  const day = isDay(value) ? value : null;
  return (
    <Labelled label={label} onClear={day && !required ? () => onChange(null) : undefined}>
      <Box label={label} text={day && dayLabel(day)} icon="calendar" open={open} onPress={() => setOpen(!open)} />
      {open && <Month value={day} onPick={(d) => { onChange(d); setOpen(false); }} />}
    </Labelled>
  );
}

export function ClockField({ label, value, onChange, required }: Props) {
  const [open, setOpen] = useState(false);
  const v = isClock(value) ? value : null;
  return (
    <Labelled label={label} onClear={v && !required ? () => onChange(null) : undefined}>
      <Box label={label} text={v && clockLabel(v)} icon="clock" open={open} onPress={() => setOpen(!open)} />
      {open && <Clock value={v} onChange={onChange} />}
    </Labelled>
  );
}

export function MonthField({ label, value, onChange, required }: Props) {
  const [open, setOpen] = useState(false);
  const v = isMonth(value) ? value : null;
  return (
    <Labelled label={label} onClear={v && !required ? () => onChange(null) : undefined}>
      <Box label={label} text={v && monthLabel(v)} icon="calendar" open={open} onPress={() => setOpen(!open)} />
      {open && <MonthGrid value={v} onPick={(m) => { onChange(m); setOpen(false); }} />}
    </Labelled>
  );
}

/** A day and a time, given back as an exact moment, so it means the same in every time zone. */
export function MomentField({ label, value, onChange, required, dayOnly }: Props & { dayOnly?: boolean }) {
  const [open, setOpen] = useState<'' | 'day' | 'time'>('');
  const at = typeof value === 'string' && value ? new Date(value) : null;
  const d = at && !isNaN(at.getTime()) ? at : null;
  const set = (day: string, time: string) => onChange(new Date(`${day}T${time}:00`).toISOString());
  return (
    <Labelled label={label} onClear={d && !required ? () => { onChange(null); setOpen(''); } : undefined}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Box grow label={`${label} day`} text={d && dayLabel(ymd(d))} icon="calendar" open={open === 'day'} onPress={() => setOpen(open === 'day' ? '' : 'day')} />
        {d && !dayOnly && <Box label={`${label} time`} text={clockLabel(clock(d))} icon="clock" open={open === 'time'} onPress={() => setOpen(open === 'time' ? '' : 'time')} />}
      </View>
      {open === 'day' && <Month value={d && ymd(d)} onPick={(day) => { set(day, d ? clock(d) : '09:00'); setOpen(''); }} />}
      {open === 'time' && d && !dayOnly && <Clock value={clock(d)} onChange={(t) => set(ymd(d), t)} />}
    </Labelled>
  );
}
