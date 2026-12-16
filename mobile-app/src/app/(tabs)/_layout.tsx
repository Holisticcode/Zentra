import { NativeTabs } from 'expo-router/native-tabs';
import { useSession } from '@/lib/session';
import { useTheme } from '@/ui/theme';

/** The five tabs at the bottom: native on both phones (iOS tab bar, Android Material navigation bar). */
export default function TabLayout() {
  const { c } = useTheme();
  const { home, can } = useSession();
  const due = (home?.counts.followupsToday ?? 0) + (home?.counts.followupsOverdue ?? 0);
  const tasks = (home?.counts.tasksToday ?? 0) + (home?.counts.tasksOverdue ?? 0);
  return (
    <NativeTabs tintColor={c.brand} backgroundColor={c.surface} indicatorColor={c.brandSoft} disableTransparentOnScrollEdge>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger hidden={!can('leads')} name="leads">
        <NativeTabs.Trigger.Label>Leads</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="group" />
        {due > 0 && <NativeTabs.Trigger.Badge>{due > 99 ? '99+' : String(due)}</NativeTabs.Trigger.Badge>}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger hidden={!can('tasks')} name="tasks">
        <NativeTabs.Trigger.Label>Tasks</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="checklist" md="checklist" />
        {tasks > 0 && <NativeTabs.Trigger.Badge>{String(tasks)}</NativeTabs.Trigger.Badge>}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger hidden={!can('calendar')} name="calendar">
        <NativeTabs.Trigger.Label>Calendar</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'ellipsis.circle', selected: 'ellipsis.circle.fill' }} md="more_horiz" />
        {(home?.counts.unread ?? 0) > 0 && <NativeTabs.Trigger.Badge />}
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
