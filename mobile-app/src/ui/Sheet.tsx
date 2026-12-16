// A panel that slides up from the bottom, and a list of choices to show in one.
import type { ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { noticeTouches } from '@/lib/presence';
import { Icon, type IconName } from './Icon';
import { Text, tap } from './kit';
import { radius, space, useTheme } from './theme';

export function Sheet({ title, close, children, footer }: { title: string; close: () => void; children: ReactNode; footer?: ReactNode }) {
  const { c } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }} {...noticeTouches}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(8,10,20,0.45)' }} />
        <View style={{ maxHeight: '85%', backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingBottom: Math.max(bottom, space.lg) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: space.lg, paddingBottom: space.sm }}>
            <Text v="h2" style={{ flex: 1 }} numberOfLines={2}>{title}</Text>
            <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Done"><Icon name="close" size={18} color={c.ink2} /></Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.lg }}>{children}</ScrollView>
          {footer && <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, flexDirection: 'row', gap: 10 }}>{footer}</View>}
        </View>
      </View>
    </Modal>
  );
}

/** An iPhone drops a question or a form that opens while this panel is still sliding away, so wait for it. */
const afterClosing = (run: () => void) => { if (Platform.OS === 'ios') setTimeout(run, 450); else run(); };

export type Choice = { id: string; name: string; color?: string; icon?: IconName; sub?: string };
export function ChoiceSheet({ title, options, value, onPick, close }: { title: string; options: Choice[]; value?: string | null; onPick: (id: string) => void; close: () => void }) {
  const { c } = useTheme();
  return (
    <Sheet title={title} close={close}>
      <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, overflow: 'hidden' }}>
        {options.map((o, i) => (
          <Pressable key={o.id} accessibilityRole="button" accessibilityLabel={o.name} accessibilityState={{ selected: o.id === value }} onPress={() => { tap(); close(); if (o.id !== value) afterClosing(() => onPick(o.id)); }}
            style={({ pressed }) => ({ minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
            {o.icon ? <Icon name={o.icon} size={18} color={o.color ?? c.brand} /> : o.color ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: o.color }} /> : null}
            <View style={{ flex: 1 }}>
              <Text v="strong">{o.name}</Text>
              {!!o.sub && <Text v="caption" tone="ink3">{o.sub}</Text>}
            </View>
            {o.id === value && <Icon name="done" size={16} color={c.brand} />}
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

/** A heading with chips under it that wrap, for filter panels. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ gap: 8 }}><Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>{title}</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View></View>;
}
