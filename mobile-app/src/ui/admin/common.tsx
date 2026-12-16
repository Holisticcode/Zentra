import { useState, type ComponentProps } from 'react';
import { Alert, Share, Switch, View } from 'react-native';
import { Button, Card, Row, Text } from '../kit';
import type { Form, Values } from '../Editor';

/** What every configuration page gets from the workspace screen. */
export type AdminProps = { k: string; path: string; d: any; edit: (form: Form) => void; refreshAll: () => void };

/** From siteConfig() in lib/website.ts. `seats` and `hooks` are null: the website has no API for them. */
export type Config = {
  seats: { used: number; max: number } | null;
  roles: { id: string; name: string }[];
  modules: { key: string; label: string; levels: string[]; group: string; help?: string; needs?: string }[];
  hooks: { meta: string; google: string; newToken: string } | null;
  importTypes: Record<string, { label: string; fields: { key: string; label: string; required?: boolean; hint?: string }[] }>;
  brandPresets: { name: string; value: string }[];
  templateVars: string[];
};

export const fail = (e: unknown) => Alert.alert('Zentra', (e as Error).message);
export const when = (v?: string | null) => (v ? new Date(v).toLocaleString() : '');

/** Asks first, then runs; a failure is shown. */
export const ask = (title: string, body: string, label: string, run: () => Promise<unknown>, destructive = true) =>
  Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: label, style: destructive ? 'destructive' : 'default', onPress: () => void run().catch(fail) }]);

/** Runs one action at a time and shows what went wrong. */
export function useBusy() {
  const [busy, setBusy] = useState('');
  const run = async (name: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(name);
    try { await fn(); } catch (e) { fail(e); } finally { setBusy(''); }
  };
  return [busy, run] as const;
}

/** A row at the top of a padded card, lined up with what's below it. */
export const Head = (p: ComponentProps<typeof Row>) => <View style={{ marginHorizontal: -16 }}><Row {...p} /></View>;

export function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 40 }}>
      <Text v="small" style={{ flex: 1 }}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange} />
    </View>
  );
}

/** A password or key that is shown only once. */
export function OneTime({ title, lines, note, onDone }: { title: string; lines: string[]; note: string; onDone: () => void }) {
  return (
    <Card style={{ gap: 12 }}>
      <Text v="h2">{title}</Text>
      <Text v="small" tone="ink2">{note}</Text>
      {lines.map((l) => <Text key={l} v="strong" selectable>{l}</Text>)}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Share" kind="secondary" size="sm" onPress={() => void Share.share({ message: lines.join('\n') }).catch(fail)} />
        <Button label="Done" size="sm" onPress={onDone} />
      </View>
    </Card>
  );
}

export const pickValues = (from: Values | null | undefined, fields: string): Values =>
  Object.fromEntries(fields.split(' ').map((f) => f.split(':')[0]).map((key) => [key, from?.[key] ?? '']));
