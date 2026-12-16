import type { ComponentProps } from 'react';
import type { Stack } from 'expo-router';
import { useTheme } from './theme';

type Opts = NonNullable<ComponentProps<typeof Stack>['screenOptions']>;

/**
 * Each tab's own header: a plain bar in the page's colour on both phones.
 * No blur or large title on iPhone: iOS 26 draws the blur as a grey block over the title.
 */
export function useTabStack(): Opts {
  const { c, dark } = useTheme();
  return {
    headerTransparent: false,
    headerShadowVisible: false,
    headerUserInterfaceStyle: dark ? 'dark' : 'light',
    headerStyle: { backgroundColor: c.bg },
    headerTitleStyle: { color: c.ink },
    headerTintColor: c.brand,
    contentStyle: { backgroundColor: c.bg },
  };
}
