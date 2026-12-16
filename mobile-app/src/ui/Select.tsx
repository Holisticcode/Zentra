import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from './Icon';
import { Text, tap } from './kit';
import { radius, useTheme } from './theme';

export type Option = { id: string; name: string };

/** A labelled choice that opens into a list, for lists too long or too wordy for chips. */
export function Select({ label, hint, value, options, onChange, disabled }: {
  label: string; hint?: string; value: string; options: Option[]; onChange: (id: string) => void; disabled?: boolean;
}) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.id === value);
  return (
    <View style={{ gap: 6 }}>
      <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>{label}</Text>
      <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, overflow: 'hidden', opacity: disabled ? 0.5 : 1 }}>
        <Pressable disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label}: ${current?.name ?? 'not set'}`} accessibilityState={{ expanded: open, disabled: !!disabled }}
          onPress={() => { tap(); setOpen((o) => !o); }} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10 }}>
          <Text v="body" tone={current ? 'ink' : 'ink3'} style={{ flex: 1 }}>{current?.name ?? 'Choose'}</Text>
          <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}><Icon name="chevron" size={13} color={c.ink3} /></View>
        </Pressable>
        {open && options.map((o) => (
          <Pressable key={o.id} accessibilityRole="button" accessibilityState={{ selected: o.id === value }} onPress={() => { tap(); setOpen(false); if (o.id !== value) onChange(o.id); }}
            style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 9, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
            <Text v="small" tone={o.id === value ? 'brand' : 'ink'} style={{ flex: 1, fontWeight: o.id === value ? '700' : '400' }}>{o.name}</Text>
            {o.id === value && <Icon name="done" size={14} color={c.brand} />}
          </Pressable>
        ))}
      </View>
      {!!hint && <Text v="caption" tone="ink3" style={{ marginLeft: 4 }}>{hint}</Text>}
    </View>
  );
}
