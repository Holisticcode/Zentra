import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { useSession } from '@/lib/session';
import { Empty, Screen } from './kit';

/** Shows a page only to people whose role includes it, even when it is opened from a link. */
export function Allowed({ perm, children }: { perm: string; children: ReactNode }) {
  const { home, can } = useSession();
  if (home && can(perm)) return children;
  return <Screen><Stack.Screen options={{ title: 'Zentra' }} /><Empty icon="lock" title="This page is unavailable" /></Screen>;
}
