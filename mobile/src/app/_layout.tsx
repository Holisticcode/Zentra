import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SessionProvider, useSession } from '@/lib/session';
import { ThemeProvider, useTheme } from '@/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Navigator() {
  const { ready, signedIn } = useSession();
  const { c, dark } = useTheme();
  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  if (!ready) return null;
  const detail = { headerShown: true, headerTintColor: c.brand, headerStyle: { backgroundColor: c.bg }, headerTitleStyle: { color: c.ink }, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' as const };
  const sheet = { ...detail, presentation: 'modal' as const };
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="lead/[id]" options={{ ...detail, title: '' }} />
          <Stack.Screen name="lead/new" options={{ ...sheet, title: 'New lead' }} />
          <Stack.Screen name="lead/call" options={{ ...sheet, title: 'Log a call' }} />
          <Stack.Screen name="task/[id]" options={{ ...detail, title: '' }} />
          <Stack.Screen name="task/new" options={{ ...sheet, title: 'New task' }} />
          <Stack.Screen name="notifications" options={{ ...detail, title: 'Notifications' }} />
          <Stack.Screen name="issues/index" options={{ ...detail, title: 'Issues' }} />
          <Stack.Screen name="issues/[key]" options={{ ...detail, title: '' }} />
          <Stack.Screen name="todo" options={{ ...detail, title: 'To-do list' }} />
          <Stack.Screen name="companies" options={{ ...sheet, title: 'Switch company' }} />
          <Stack.Screen name="delete-account" options={{ ...detail, title: 'Delete account' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" />
          <Stack.Screen name="signup" options={{ ...detail, title: 'Create account' }} />
          <Stack.Screen name="delete-signed-out" options={{ ...detail, title: 'Delete account' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

function Themed() {
  const { home } = useSession();
  return <ThemeProvider brand={home?.company.brandColor}><Navigator /></ThemeProvider>;
}

export default function RootLayout() {
  return <SessionProvider><Themed /></SessionProvider>;
}
