import { Stack } from 'expo-router';
import { useTabStack } from '@/ui/headers';

export default function CalendarLayout() {
  return <Stack screenOptions={useTabStack()} />;
}
