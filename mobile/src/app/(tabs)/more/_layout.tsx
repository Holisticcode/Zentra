import { Stack } from 'expo-router';
import { useTabStack } from '@/ui/headers';

export default function MoreLayout() {
  return <Stack screenOptions={useTabStack()} />;
}
