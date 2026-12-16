import { Stack } from 'expo-router';
import { useTabStack } from '@/ui/headers';

export default function TasksLayout() {
  return <Stack screenOptions={useTabStack()} />;
}
