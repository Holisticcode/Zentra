import { Stack } from 'expo-router';
import { useTabStack } from '@/ui/headers';

export default function LeadsLayout() {
  return <Stack screenOptions={useTabStack()} />;
}
