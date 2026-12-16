import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { PresenceProvider } from '@/lib/presence';
import { PushProvider } from '@/lib/push';
import { SessionProvider, useSession } from '@/lib/session';
import { ThemeProvider, useTheme } from '@/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Navigator() {
  const { ready, signedIn, home } = useSession();
  const { c, dark } = useTheme();
  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  if (!ready) return null;
  const detail = { headerShown: true, headerUserInterfaceStyle: dark ? 'dark' as const : 'light' as const, headerTintColor: c.brand, headerStyle: { backgroundColor: c.bg }, headerTitleStyle: { color: c.ink }, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' as const };
  const sheet = { ...detail, presentation: 'modal' as const };
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack key={home?.company.id ?? "guest"} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="workspace" options={detail} />
          <Stack.Screen name="pipeline" options={{ ...detail, title: 'Pipeline' }} />
          <Stack.Screen name="messages" options={{ ...detail, title: 'Messages' }} />
          <Stack.Screen name="chat/[id]" options={{ ...detail, title: '' }} />
          <Stack.Screen name="plan/[id]" options={{ ...detail, title: '' }} />
          <Stack.Screen name="lead/[id]" options={{ ...detail, title: '' }} />
          <Stack.Screen name="lead/new" options={{ ...sheet, title: 'New lead' }} />
          <Stack.Screen name="lead/call" options={{ ...sheet, title: 'Log a call' }} />
          <Stack.Screen name="task/[id]" options={{ ...detail, title: '' }} />
          <Stack.Screen name="task/new" options={{ ...sheet, title: 'New task' }} />
          <Stack.Screen name="notifications" options={{ ...detail, title: 'Notifications' }} />
          <Stack.Screen name="alerts" options={{ ...detail, title: 'Phone notifications' }} />
          <Stack.Screen name="issues/index" options={{ ...detail, title: 'Issues' }} />
          <Stack.Screen name="issues/[key]" options={{ ...detail, title: '' }} />
          <Stack.Screen name="todo" options={{ ...detail, title: 'To-do list' }} />
          <Stack.Screen name="companies" options={{ ...sheet, title: 'Switch company' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

function Themed() {
  const { home } = useSession();
  return <ThemeProvider brand={home?.company.brandColor}><PresenceProvider><PushProvider><Navigator /></PushProvider></PresenceProvider></ThemeProvider>;
}

export default function RootLayout() {
  return <SessionProvider><Themed /></SessionProvider>;
}
