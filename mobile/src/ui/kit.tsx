// The building blocks every screen uses, so the whole app looks and behaves the same.
import * as Haptics from 'expo-haptics';
import { type ReactNode } from 'react';
import {
  ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text as RNText, TextInput, View,
  type PressableProps, type ScrollViewProps, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { initials } from '@/lib/format';
import { Icon, type IconName } from './Icon';
import { alpha, radius, space, useTheme } from './theme';

export const tap = (kind: 'light' | 'medium' | 'success' | 'warning' = 'light') => {
  if (Platform.OS === 'web') return;
  if (kind === 'success' || kind === 'warning') void Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  else void Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
};

// ------------------------------------------------------------------ text
const T = {
  hero: { fontSize: 30, fontWeight: '800', letterSpacing: -0.6, lineHeight: 36 },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3, lineHeight: 28 },
  h2: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2, lineHeight: 22 },
  body: { fontSize: 16, fontWeight: '400', lineHeight: 22 },
  strong: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  small: { fontSize: 14, fontWeight: '400', lineHeight: 19 },
  caption: { fontSize: 12.5, fontWeight: '500', lineHeight: 16 },
  num: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, lineHeight: 32, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;

export function Text({ v = 'body', tone = 'ink', style, children, numberOfLines, selectable }: {
  v?: keyof typeof T; tone?: 'ink' | 'ink2' | 'ink3' | 'brand' | 'danger' | 'ok' | 'warn' | 'onBrand' | 'brandInk';
  style?: StyleProp<TextStyle>; children: ReactNode; numberOfLines?: number; selectable?: boolean;
}) {
  const { c } = useTheme();
  return <RNText style={[T[v], { color: c[tone] }, style]} numberOfLines={numberOfLines} selectable={selectable}>{children}</RNText>;
}

// ------------------------------------------------------------------ surfaces
export function Card({ children, style, onPress, pad = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; pad?: boolean }) {
  const { c, dark } = useTheme();
  const s: StyleProp<ViewStyle> = [{
    backgroundColor: c.surface, borderRadius: radius.lg, padding: pad ? space.lg : 0,
    borderWidth: dark ? StyleSheet.hairlineWidth : 0, borderColor: c.line,
    shadowColor: '#11162F', shadowOpacity: dark ? 0 : 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: dark ? 0 : 1,
  }, style];
  if (!onPress) return <View style={s}>{children}</View>;
  return <Pressable onPress={onPress} style={({ pressed }) => [s, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}>{children}</Pressable>;
}

/** Scrolling screen body with pull-to-refresh and room for the tab bar. */
export function Screen({ children, onRefresh, refreshing = false, style, ...rest }: ScrollViewProps & { onRefresh?: () => void; refreshing?: boolean }) {
  const { c } = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={[{ padding: space.lg, paddingBottom: 120, gap: space.lg }, style]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.brand} colors={[c.brand]} /> : undefined}
      {...rest}>
      {children}
    </ScrollView>
  );
}

export function Section({ title, action, children }: { title: string; action?: { label: string; onPress: () => void }; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <Text v="h2">{title}</Text>
        {action && <Pressable onPress={action.onPress} hitSlop={10}><Text v="small" tone="brand" style={{ fontWeight: '600' }}>{action.label}</Text></Pressable>}
      </View>
      {children}
    </View>
  );
}

// ------------------------------------------------------------------ actions
export function Button({ label, icon, onPress, kind = 'primary', busy, disabled, style, size = 'md' }: {
  label: string; icon?: IconName; onPress: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; busy?: boolean; disabled?: boolean;
  style?: StyleProp<ViewStyle>; size?: 'md' | 'sm';
}) {
  const { c } = useTheme();
  const bg = kind === 'primary' ? c.brand : kind === 'secondary' ? c.brandSoft : kind === 'danger' ? alpha(c.danger, 0.12) : 'transparent';
  const fg = kind === 'primary' ? c.onBrand : kind === 'danger' ? c.danger : c.brandInk;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled || busy} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [{
        height: size === 'sm' ? 38 : 50, paddingHorizontal: size === 'sm' ? 14 : 20, borderRadius: radius.pill, backgroundColor: bg,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
      }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <>
        {icon && <Icon name={icon} size={size === 'sm' ? 15 : 18} color={fg} />}
        <RNText style={{ color: fg, fontSize: size === 'sm' ? 14 : 16, fontWeight: '700' }}>{label}</RNText>
      </>}
    </Pressable>
  );
}

/** Round icon button with a label underneath (Call, WhatsApp, Email…). */
export function Action({ icon, label, onPress, color, disabled }: { icon: IconName; label: string; onPress: () => void; color?: string; disabled?: boolean }) {
  const { c } = useTheme();
  const tint = color ?? c.brand;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => ({ alignItems: 'center', gap: 6, flex: 1, opacity: disabled ? 0.35 : pressed ? 0.7 : 1 })}>
      <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: alpha(tint, 0.14), alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={22} color={tint} />
      </View>
      <Text v="caption" tone="ink2">{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, on, onPress, color, icon }: { label: string; on?: boolean; onPress?: () => void; color?: string; icon?: IconName }) {
  const { c } = useTheme();
  const tint = color ?? c.brand;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress && (() => { tap(); onPress(); })}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: radius.pill,
        backgroundColor: on ? tint : c.surface, borderWidth: 1, borderColor: on ? tint : c.line, opacity: pressed ? 0.8 : 1,
      })}>
      {icon ? <Icon name={icon} size={14} color={on ? '#fff' : tint} /> : color && !on ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tint }} /> : null}
      <RNText style={{ fontSize: 14, fontWeight: '600', color: on ? '#fff' : c.ink }}>{label}</RNText>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }} style={{ flexGrow: 0 }}>{children}</ScrollView>;
}

/** Two to four options side by side (Open / Completed / All). */
export function Segmented<K extends string>({ value, options, onChange }: { value: K; options: [K, string][]; onChange: (k: K) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.surface2, borderRadius: radius.md, padding: 3 }} accessibilityRole="tablist">
      {options.map(([k, l]) => {
        const on = k === value;
        return (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { tap(); onChange(k); }}
            style={{ flex: 1, height: 34, borderRadius: radius.md - 3, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.surface : 'transparent',
              shadowColor: '#000', shadowOpacity: on ? 0.08 : 0, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: on ? 1 : 0 }}>
            <RNText style={{ fontSize: 14, fontWeight: on ? '700' : '500', color: on ? c.ink : c.ink2 }}>{l}</RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

// ------------------------------------------------------------------ people & status
export function Avatar({ name, color, size = 40 }: { name: string; color?: string | null; size?: number }) {
  const { c } = useTheme();
  const tint = color || c.brand;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: alpha(tint, 0.16), alignItems: 'center', justifyContent: 'center' }}>
      <RNText style={{ color: tint, fontWeight: '700', fontSize: size * 0.38 }}>{initials(name)}</RNText>
    </View>
  );
}

export function Pill({ label, color, solid }: { label: string; color: string; solid?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, height: 24, borderRadius: radius.pill, backgroundColor: solid ? color : alpha(color, 0.14), alignSelf: 'flex-start' }}>
      {!solid && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />}
      <RNText style={{ fontSize: 12.5, fontWeight: '700', color: solid ? '#fff' : color }} numberOfLines={1}>{label}</RNText>
    </View>
  );
}

export function Badge({ n }: { n: number }) {
  const { c } = useTheme();
  if (!n) return null;
  return (
    <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: c.danger, alignItems: 'center', justifyContent: 'center' }}>
      <RNText style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>{n > 99 ? '99+' : n}</RNText>
    </View>
  );
}

// ------------------------------------------------------------------ lists
export function Row({ icon, iconColor, title, sub, right, onPress, chevron = !!onPress, danger }: {
  icon?: IconName; iconColor?: string; title: string; sub?: string | null; right?: ReactNode; onPress?: () => void; chevron?: boolean; danger?: boolean;
}) {
  const { c } = useTheme();
  const tint = danger ? c.danger : iconColor ?? c.brand;
  return (
    <Pressable onPress={onPress && (() => { tap(); onPress(); })} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13, paddingHorizontal: space.lg, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
      {icon && <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: alpha(tint, 0.14), alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={17} color={tint} /></View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text v="strong" tone={danger ? 'danger' : 'ink'} numberOfLines={1}>{title}</Text>
        {!!sub && <Text v="small" tone="ink3" numberOfLines={2}>{sub}</Text>}
      </View>
      {right}
      {chevron && <Icon name="chevron" size={14} color={c.ink3} />}
    </Pressable>
  );
}
export function Divider({ inset = 0 }: { inset?: number }) {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginLeft: inset }} />;
}

export function Empty({ icon = 'list', title, body, action }: { icon?: IconName; title: string; body?: string; action?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24, gap: 10 }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={28} color={c.brand} /></View>
      <Text v="h2" style={{ textAlign: 'center' }}>{title}</Text>
      {body && <Text v="small" tone="ink2" style={{ textAlign: 'center', maxWidth: 300 }}>{body}</Text>}
      {action}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const { c } = useTheme();
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48, gap: 12, backgroundColor: c.bg }}><ActivityIndicator color={c.brand} size="large" />{label && <Text v="small" tone="ink3">{label}</Text>}</View>;
}

export function ErrorNote({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ backgroundColor: alpha(c.danger, 0.1), borderRadius: radius.md, padding: space.md, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Icon name="warning" size={18} color={c.danger} />
      <Text v="small" tone="danger" style={{ flex: 1 }}>{text}</Text>
      {onRetry && <Pressable onPress={onRetry} hitSlop={8}><Text v="small" tone="danger" style={{ fontWeight: '700' }}>Retry</Text></Pressable>}
    </View>
  );
}

// ------------------------------------------------------------------ forms
export function Field({ label, hint, multiline, style, ...rest }: TextInputProps & { label: string; hint?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>{label}</Text>
      <TextInput placeholderTextColor={c.ink3} multiline={multiline}
        style={[{
          minHeight: 50, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, color: c.ink,
          paddingHorizontal: 14, paddingVertical: multiline ? 12 : 0, fontSize: 16, textAlignVertical: multiline ? 'top' : 'center',
        }, multiline && { minHeight: 96 }, style]} {...rest} />
      {hint && <Text v="caption" tone="ink3" style={{ marginLeft: 4 }}>{hint}</Text>}
    </View>
  );
}

export function Pressy(props: PressableProps & { children: ReactNode }) {
  return <Pressable {...props} style={(s) => [typeof props.style === 'function' ? props.style(s) : props.style, s.pressed && { opacity: 0.7 }]} />;
}
