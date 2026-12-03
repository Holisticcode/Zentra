import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useSession } from '@/lib/session';
import { Icon } from '@/ui/Icon';
import { Card, Divider, Row, Screen, Text, tap } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** Every company this sign-in can open. Each one keeps its own data; switching never mixes them. */
export default function Companies() {
  const { c } = useTheme();
  const { home, switchCompany } = useSession();
  const [busy, setBusy] = useState<number | null>(null);
  if (!home) return null;

  const pick = async (id: number) => {
    if (id === home.company.id) { router.back(); return; }
    setBusy(id);
    try { await switchCompany(id); tap('success'); router.dismissTo('/'); }
    catch (e) { Alert.alert('Couldn’t switch', (e as Error).message); }
    setBusy(null);
  };

  return (
    <Screen>
      <Text v="small" tone="ink2">Pick the company to work in. Leads, tasks and team are separate for each one.</Text>
      <Card pad={false}>
        {home.companies.map((co, i) => (
          <View key={co.id}>
            {i > 0 && <Divider inset={64} />}
            <Row icon="building" title={co.name} sub={co.blocked ? 'Paused — ask your admin' : co.role}
              onPress={co.blocked ? undefined : () => pick(co.id)} chevron={false}
              right={busy === co.id ? <ActivityIndicator color={c.brand} /> : co.id === home.company.id ? <Icon name="check" size={20} color={c.brand} /> : undefined} />
          </View>
        ))}
      </Card>
    </Screen>
  );
}
