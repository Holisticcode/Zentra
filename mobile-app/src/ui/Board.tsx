// Columns side by side, one screen-width each with the next one peeking in. Used by Pipeline and Tasks.
import { useRef, useState, type ReactElement } from 'react';
import { FlatList, RefreshControl, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { Chip, Text } from './kit';
import { radius, space, useTheme } from './theme';

export type Column<T> = { key: string; label: string; color: string; items: T[] };
const GAP = 12;

export function Board<T extends { id: string }>({ columns, card, refreshing, onRefresh, empty }: {
  columns: Column<T>[]; card: (item: T) => ReactElement; refreshing: boolean; onRefresh: () => void; empty: string;
}) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const col = Math.min(330, width - 64);
  const pager = useRef<ScrollViewInstance>(null), tabs = useRef<ScrollViewInstance>(null);
  const [at, setAt] = useState(0);
  const show = (i: number) => { setAt(i); tabs.current?.scrollTo({ x: Math.max(0, i * 110 - 60), animated: true }); };
  return (
    <View style={{ flex: 1, gap: 10 }}>
      <ScrollView ref={tabs} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: space.lg }}>
        {columns.map((x, i) => <Chip key={x.key} label={`${x.label} · ${x.items.length}`} color={x.color} on={i === at} onPress={() => { show(i); pager.current?.scrollTo({ x: i * (col + GAP), animated: true }); }} />)}
      </ScrollView>
      <ScrollView ref={pager} horizontal showsHorizontalScrollIndicator={false} snapToInterval={col + GAP} decelerationRate="fast" scrollEventThrottle={64}
        onScroll={(e) => { const i = Math.min(columns.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / (col + GAP)))); if (i !== at) show(i); }}
        contentContainerStyle={{ gap: GAP, paddingHorizontal: space.lg }} style={{ flex: 1 }}>
        {columns.map((x) => (
          <View key={x.key} style={{ width: col, backgroundColor: c.surface2, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, overflow: 'hidden' }}>
            <View style={{ height: 3, backgroundColor: x.color }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 12, paddingBottom: 6 }}>
              <Text v="strong">{x.label}</Text><Text v="strong" tone="ink3">{x.items.length}</Text>
            </View>
            <FlatList data={x.items} keyExtractor={(t) => t.id} renderItem={({ item }) => card(item)} nestedScrollEnabled
              contentContainerStyle={{ gap: 8, padding: 10, paddingBottom: 120 }}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.brand} colors={[c.brand]} />}
              ListEmptyComponent={<Text v="small" tone="ink3" style={{ textAlign: 'center', paddingVertical: 28 }}>{empty}</Text>} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
