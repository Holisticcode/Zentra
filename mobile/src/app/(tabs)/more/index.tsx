import Constants from 'expo-constants';
import { router, Stack } from 'expo-router';
import * as Updates from 'expo-updates';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, Linking, Platform, View } from 'react-native';
import { useSession } from '@/lib/session';
import { Avatar, Badge, Card, Divider, Row, Screen, Section, Text, tap } from '@/ui/kit';
import { space, useTheme } from '@/ui/theme';

export default function MoreTab() {
  const { c } = useTheme();
  const { home, server, signOut, can } = useSession();
  const [checking, setChecking] = useState(false);
  if (!home) return null;
  const me = home.me;
  const version = Constants.expoConfig?.version ?? '1.0.0';

  const checkUpdate = async () => {
    if (Platform.OS === 'web' || __DEV__) { Alert.alert('Up to date', 'Updates install on their own in the store version of the app.'); return; }
    if (!Updates.isEnabled) {
      if (Platform.OS === 'android') void Linking.openURL('market://details?id=com.holisticgroup.zentra').catch(() => {});
      else Alert.alert('Updates', 'New versions of Zentra come through the App Store and install on their own.');
      return;
    }
    setChecking(true);
    try {
      const r = await Updates.checkForUpdateAsync();
      if (r.isAvailable) {
        await Updates.fetchUpdateAsync();
        tap('success');
        Alert.alert('Update ready', 'Zentra will restart to finish updating.', [{ text: 'Restart now', onPress: () => void Updates.reloadAsync() }]);
      } else Alert.alert('Up to date', 'You have the latest version of Zentra.');
    } catch (e) { Alert.alert('Couldn’t check', (e as Error).message); }
    setChecking(false);
  };
  const confirmSignOut = () => {
    if (Platform.OS === 'web') { void signOut(); return; }
    Alert.alert('Sign out of Zentra?', 'You’ll need your email and password to sign back in.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: 'More' }} />
      <Screen>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={me.name} color={c.brand} size={56} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text v="h2" numberOfLines={1}>{me.name}</Text>
            {!!me.email && <Text v="small" tone="ink3" numberOfLines={1}>{me.email}</Text>}
            <Text v="caption" tone="brand" style={{ marginTop: 2 }}>{me.isOwner ? 'Owner' : me.role} · {home.company.name}</Text>
          </View>
        </Card>

        <Section title="Work">
          <Card pad={false}>
            <Row icon="bell" title="Notifications" onPress={() => router.push('/notifications')} right={home.counts.unread ? <Badge n={home.counts.unread} /> : undefined} />
            {can('todo') && <><Divider inset={64} /><Row icon="list" iconColor="#0EA5E9" title="To-do list" sub="Your quick personal list" onPress={() => router.push('/todo')} /></>}
            {can('issues') && <><Divider inset={64} /><Row icon="bug" iconColor="#E5484D" title="Issues" sub="Project issues, and ones shared with you" onPress={() => router.push('/issues')} /></>}
            {!can('issues') && <><Divider inset={64} /><Row icon="bug" iconColor="#E5484D" title="Shared issues" sub="Projects other people shared with you" onPress={() => router.push('/issues')} /></>}
          </Card>
        </Section>

        <Section title="Account">
          <Card pad={false}>
            {home.companies.length > 1 && <><Row icon="swap" iconColor="#A855F7" title="Switch company" sub={`${home.companies.length} companies`} onPress={() => router.push('/companies')} /><Divider inset={64} /></>}
            <Row icon="web" iconColor="#10B981" title="Open Zentra website" sub="Reports, settings and everything else" onPress={() => void WebBrowser.openBrowserAsync(server)} />
            <Divider inset={64} />
            <Row icon="refresh" iconColor="#F59E0B" title={checking ? 'Checking…' : 'Check for updates'} onPress={checkUpdate} chevron={false} />
            <Divider inset={64} />
            <Row icon="logout" title="Sign out" danger onPress={confirmSignOut} chevron={false} />
            {!!me.id && <><Divider inset={64} /><Row icon="trash" title="Delete account" sub="Permanently delete your account and data" danger onPress={() => router.push('/delete-account')} /></>}
          </Card>
        </Section>

        <Text v="caption" tone="ink3" style={{ textAlign: 'center', marginTop: space.sm }}>
          Zentra {version}{Updates.updateId ? ` · ${Updates.updateId.slice(0, 8)}` : ''}{'\n'}{server.replace(/^https?:\/\//, '')}
        </Text>
      </Screen>
    </>
  );
}
