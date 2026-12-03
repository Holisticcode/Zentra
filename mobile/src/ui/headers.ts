import type { ComponentProps } from 'react';
import { Platform } from 'react-native';
import type { Stack } from 'expo-router';
import { useTheme } from './theme';

type Opts = NonNullable<ComponentProps<typeof Stack>['screenOptions']>;

/** Each tab's own header: a large title that shrinks as you scroll on iPhone, a Material top bar on Android. */
export function useTabStack(): Opts {
  const { c } = useTheme();
  const ios = Platform.OS === 'ios';
  return {
    headerLargeTitle: ios,
    headerTransparent: ios,
    headerBlurEffect: 'systemChromeMaterial',
    headerShadowVisible: false,
    headerLargeTitleShadowVisible: false,
    headerStyle: ios ? undefined : { backgroundColor: c.bg },
    headerTitleStyle: { color: c.ink },
    headerLargeTitleStyle: { color: c.ink },
    headerTintColor: c.brand,
    contentStyle: { backgroundColor: c.bg },
  };
}
