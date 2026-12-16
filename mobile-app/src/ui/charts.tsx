// Small charts for a phone. Every one shows its numbers as text, or on a tap, so colour is never the only clue.
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Card, Text, tap } from './kit';
import { alpha, space, useTheme } from './theme';

/** Checked for colour-blind readers against the app's light and dark card colours. Always used in this order. */
export const useSeries = () => (useTheme().dark ? ['#338CED', '#E76624', '#00A888'] : ['#257DE0', '#F47230', '#00B894']);
export const count = (n: number) => Math.round(n).toLocaleString();
type Format = (n: number) => string;
export type TableData = { head: string[]; rows: (string | number)[][] };

export function ChartCard({ title, sub, table, children }: { title: string; sub?: string; table?: TableData; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><Text v="h2">{title}</Text>{!!sub && <Text v="caption" tone="ink3">{sub}</Text>}</View>
        {!!table?.rows.length && <Pressable onPress={() => { tap(); setAsTable(!asTable); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${title}: ${asTable ? 'show chart' : 'show table'}`}><Text v="small" tone="brand" style={{ fontWeight: '600' }}>{asTable ? 'Chart' : 'Table'}</Text></Pressable>}
      </View>
      {asTable && table ? <Table {...table} /> : children}
    </Card>
  );
}
export const Nothing = ({ text = 'Nothing to show for this period.' }: { text?: string }) => <Text v="small" tone="ink3">{text}</Text>;

/** Headline numbers, two to a row. */
export function Tiles({ items }: { items: { label: string; value: string; sub?: string; tone?: 'danger' | 'ok'; onPress?: () => void }[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {items.map((t) => (
        <Card key={t.label} onPress={t.onPress && (() => { tap(); t.onPress!(); })} style={{ flexBasis: '46%', flexGrow: 1, padding: 14, gap: 2 }}>
          <Text v="num" tone={t.tone ?? 'ink'} numberOfLines={1}>{t.value}</Text>
          <Text v="small" tone="ink2">{t.label}</Text>
          {!!t.sub && <Text v="caption" tone="ink3">{t.sub}</Text>}
        </Card>
      ))}
    </View>
  );
}

/** Amounts by name, longest first as given. One colour, with each amount written beside its bar. */
export function Bars({ rows, format = count, limit = 8 }: { rows: { label: string; value: number; note?: string; onPress?: () => void }[]; format?: Format; limit?: number }) {
  const { c } = useTheme();
  const [all, setAll] = useState(false);
  if (!rows.some((r) => r.value)) return <Nothing />;
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <View style={{ gap: 12 }}>
      {(all ? rows : rows.slice(0, limit)).map((r, i) => (
        <Pressable key={i} disabled={!r.onPress} onPress={r.onPress} accessible accessibilityLabel={`${r.label}: ${format(r.value)}${r.note ? `, ${r.note}` : ''}`} style={{ gap: 5 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Text v="small" style={{ flex: 1 }} numberOfLines={1}>{r.label}</Text>
            {!!r.note && <Text v="small" tone="ink3">{r.note}</Text>}
            <Text v="small" style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>{format(r.value)}</Text>
          </View>
          <View style={{ height: 8, width: `${Math.max(0, r.value / max) * 100}%`, minWidth: r.value > 0 ? 3 : 0, backgroundColor: c.brand, borderTopRightRadius: 4, borderBottomRightRadius: 4 }} />
        </Pressable>
      ))}
      {rows.length > limit && <Pressable onPress={() => setAll(!all)} hitSlop={8} accessibilityRole="button"><Text v="small" tone="brand" style={{ fontWeight: '600' }}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Text></Pressable>}
    </View>
  );
}

/** Amounts over time, stacked when there is more than one series. Tap a column to read it. */
export function Columns({ data, series, format = count }: { data: { label: string; values: number[] }[]; series: { name: string; color?: string }[]; format?: Format }) {
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const top = Math.max(0, ...data.map((d) => sum(d.values)));
  if (!top) return <Nothing />;
  const H = 150, step = (top < 10 ? [2, 4, 6, 8, 10] : [1, 1.2, 1.6, 2, 3, 4, 6, 8, 10]).map((m) => Math.round(m * 10 ** Math.floor(Math.log10(top)))).find((s) => s >= top) ?? top;
  const max = step; // always even, so the middle line is a whole number
  const slot = Math.max(width / data.length, 8), bar = Math.min(24, Math.max(4, slot - Math.max(2, slot * 0.25)));
  const now = picked !== null ? data[picked] : undefined;
  const ends = [...new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])];
  return (
    <View style={{ gap: 10 }}>
      <View style={{ minHeight: 38 }} accessibilityLiveRegion="polite">
        <Text v="strong">{now ? `${now.label} · ${format(sum(now.values))}` : `${format(data.reduce((a, d) => a + sum(d.values), 0))} in total`}</Text>
        <Text v="caption" tone="ink3">{now ? (series.length > 1 ? series.map((s, i) => `${s.name} ${format(now.values[i] ?? 0)}`).join(' · ') : '') : 'Tap a column to see its numbers'}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {[0, 0.5, 1].map((y) => <View key={y} style={{ position: 'absolute', left: 0, right: 0, top: H * y, height: 1, backgroundColor: c.line }} />)}
          {width > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} scrollEnabled={slot * data.length > width + 1} contentOffset={{ x: Math.max(0, slot * data.length - width), y: 0 }}>
              <View>
                <View style={{ flexDirection: 'row', height: H }}>
                  {data.map((d, i) => {
                    const shown = d.values.map((v, s) => [v, s]).filter(([v]) => v > 0);
                    return (
                      <Pressable key={i} onPress={() => { tap(); setPicked(picked === i ? null : i); }} accessibilityRole="button" accessibilityLabel={`${d.label}: ${format(sum(d.values))}`}
                        style={{ width: slot, height: H, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: picked === i ? c.surface2 : 'transparent' }}>
                        {[...shown].reverse().map(([v, s], k) => (
                          <View key={s} style={{ width: bar, height: Math.max(2, (v / max) * H - (k < shown.length - 1 ? 2 : 0)), marginBottom: k < shown.length - 1 ? 2 : 0, backgroundColor: series[s].color ?? c.brand, borderTopLeftRadius: k ? 0 : Math.min(4, bar / 2), borderTopRightRadius: k ? 0 : Math.min(4, bar / 2) }} />
                        ))}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </ScrollView>
          )}
          <View style={{ flexDirection: 'row', justifyContent: data.length > 1 ? 'space-between' : 'center', marginTop: 6 }}>{slot * data.length <= width + 1 && ends.map((i) => <Text key={i} v="caption" tone="ink3">{data[i].label}</Text>)}</View>
        </View>
        <View style={{ height: H, justifyContent: 'space-between', marginTop: -8, marginBottom: 8 }}>{[max, max / 2, 0].map((v) => <Text key={v} v="caption" tone="ink3">{format(v)}</Text>)}</View>
      </View>
      {series.length > 1 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>{series.map((s) => <View key={s.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: s.color }} /><Text v="caption" tone="ink2">{s.name}</Text></View>)}</View>}
    </View>
  );
}

/** How far towards a target. */
export function Progress({ label, achieved, target, format = count, onPress }: { label: string; achieved: number; target: number | null; format?: Format; onPress?: () => void }) {
  const { c } = useTheme();
  const part = target ? achieved / target : 0;
  return (
    <Pressable disabled={!onPress} onPress={onPress && (() => { tap(); onPress(); })} accessible accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${label}: ${format(achieved)}${target === null ? ', no target' : ` of ${format(target)}`}`} style={({ pressed }) => ({ gap: 6, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Text v="small" style={{ flex: 1 }}>{label}</Text>
        <Text v="small" style={{ fontWeight: '700' }}>{format(achieved)}</Text>
        <Text v="small" tone="ink3">{target === null ? (onPress ? 'Set target' : 'No target') : `of ${format(target)}${target ? ` · ${Math.round(part * 100)}%` : ''}`}</Text>
      </View>
      {target !== null && <View style={{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: alpha(c.brand, 0.16) }}><View style={{ height: 8, width: `${Math.min(1, part) * 100}%`, borderRadius: 4, backgroundColor: c.brand }} /></View>}
    </Pressable>
  );
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hour = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`;
/** When things happen: days down, two-hour blocks across. Darker is more. */
export function Heat({ cells, what }: { cells: { dow: number; hour: number; n: number }[]; what: string }) {
  const { c } = useTheme();
  const [picked, setPicked] = useState<[number, number] | null>(null);
  const at = (d: number, b: number) => cells.filter((x) => x.dow === d + 1 && Math.floor(x.hour / 2) === b).reduce((a, x) => a + x.n, 0);
  const grid = DAYS.map((_, d) => Array.from({ length: 12 }, (_, b) => at(d, b)));
  const max = Math.max(...grid.flat());
  if (!max) return <Nothing />;
  let best: [number, number] = [0, 0];
  grid.forEach((row, d) => row.forEach((n, b) => { if (n > grid[best[0]][best[1]]) best = [d, b]; }));
  const [d, b] = picked ?? best;
  return (
    <View style={{ gap: 10 }}>
      <View><Text v="strong">{DAYS[d]} {hour(b * 2)} to {hour(b * 2 + 2)} · {count(grid[d][b])} {what}</Text><Text v="caption" tone="ink3">{picked ? 'Darker means more' : 'Busiest time. Tap a square to see others.'}</Text></View>
      <View style={{ gap: 2 }}>
        {grid.map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 2, alignItems: 'center' }}>
            <Text v="caption" tone="ink3" style={{ width: 32 }}>{DAYS[i]}</Text>
            {row.map((n, j) => <Pressable key={j} onPress={() => { tap(); setPicked([i, j]); }} accessibilityRole="button" accessibilityLabel={`${DAYS[i]} ${hour(j * 2)}: ${n} ${what}`}
              style={{ flex: 1, height: 26, borderRadius: 4, borderWidth: i === d && j === b ? 2 : 0, borderColor: c.ink, backgroundColor: n ? alpha(c.brand, 0.15 + 0.85 * (n / max)) : c.surface2 }} />)}
          </View>
        ))}
        <View style={{ flexDirection: 'row', marginLeft: 34 }}>{[0, 6, 12, 18].map((h) => <Text key={h} v="caption" tone="ink3" style={{ flex: 1 }}>{hour(h)}</Text>)}</View>
      </View>
    </View>
  );
}

/** Rows and columns that scroll sideways when they don't fit. */
export function Table({ head, rows }: TableData) {
  const { c } = useTheme();
  const [limit, setLimit] = useState(15);
  if (!rows.length) return <Nothing />;
  const cell = (i: number) => ({ width: i ? 92 : 132, paddingVertical: 9, paddingRight: i ? 0 : 8 });
  return (
    <View style={{ gap: space.sm }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.line }}>{head.map((h, i) => <View key={i} style={cell(i)}><Text v="caption" tone="ink3" style={{ textAlign: i ? 'right' : 'left' }}>{h}</Text></View>)}</View>
          {rows.slice(0, limit).map((r, k) => (
            <View key={k} style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.line }}>
              {r.map((v, i) => <View key={i} style={cell(i)}><Text v="small" style={{ textAlign: i ? 'right' : 'left', fontWeight: i ? '400' : '600', fontVariant: ['tabular-nums'] }}>{typeof v === 'number' ? v.toLocaleString() : v}</Text></View>)}
            </View>
          ))}
        </View>
      </ScrollView>
      {rows.length > limit && <Pressable onPress={() => setLimit(limit + 30)} hitSlop={8} accessibilityRole="button"><Text v="small" tone="brand" style={{ fontWeight: '600' }}>Show more ({rows.length - limit} left)</Text></Pressable>}
    </View>
  );
}
