import Constants from 'expo-constants';
import { router, Stack } from 'expo-router';
import { modules, open, config } from '@/lib/modules';
import { Alert, Platform, View } from 'react-native';
import { usePresence } from '@/lib/presence';
import { pushSupported } from '@/lib/push';
import { useSession } from '@/lib/session';
import { Avatar, Badge, Card, Divider, Row, Screen, Section, Text } from '@/ui/kit';
import { space, useTheme } from '@/ui/theme';

export default function MoreTab() {
  const { c } = useTheme();
  const { home, signOut, can } = useSession();
  const { unreadMessages } = usePresence();
  if (!home) return null;
  const me = home.me;
  const version = Constants.expoConfig?.version ?? '1.0.0';

  const confirmSignOut = () => {
    if (Platform.OS === 'web') { void signOut(); return; }
    Alert.alert('Sign out of Zentra?', 'You’ll need your email and password to sign back in.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: 'More' }} />
      <Screen>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={me.name} color={c.brand} size={56} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text v="h2" numberOfLines={1}>{me.name}</Text>
            {!!me.email && <Text v="small" tone="ink3" numberOfLines={1}>{me.email}</Text>}
            <Text v="caption" tone="brand" style={{ marginTop: 2 }}>{me.isOwner ? 'Owner' : me.role} · {home.company.name}</Text>
          </View>
        </Card>

        {['Overview','Sales','Work'].map(group=>{
          const rows=modules.filter(([k,,,g])=>group===g && can(k) && (k!=='dashboard' || can('leads')));
          return rows.length ? <Section key={group} title={group}><Card pad={false}>
            {rows.map(([key,label,icon])=><Row key={key} title={label} icon={icon} onPress={()=>open(key)} right={key==='messages'&&unreadMessages?<Badge n={unreadMessages}/>:undefined}/>)}
          </Card></Section>:null
        })}
        <Section title="Personal">
          <Card pad={false}>
            {(can('leads') || can('tasks')) && <><Row icon="search" title="Search" sub="Leads and tasks" onPress={() => open('search', '', 'Search')} /><Divider inset={64} /></>}
            <Row icon="bell" title="Notifications" onPress={() => router.push('/notifications')} right={home.counts.unread ? <Badge n={home.counts.unread} /> : undefined} />
            {can('todo') && <><Divider inset={64} /><Row icon="list" iconColor="#0EA5E9" title="To-do list" sub="Your quick personal list" onPress={() => router.push('/todo')} /></>}
            {can('issues') && <><Divider inset={64} /><Row icon="bug" iconColor="#E5484D" title="Issues" sub="Project issues, and ones shared with you" onPress={() => router.push('/issues')} /></>}
            {!can('issues') && <><Divider inset={64} /><Row icon="bug" iconColor="#E5484D" title="Shared issues" sub="Projects other people shared with you" onPress={() => router.push('/issues')} /></>}
          </Card>
        </Section>

        {config.some(([,,key])=>can(key,key==='data'?1:2)) && <Section title="Configuration"><Card pad={false}>
          {config.filter(([,,key])=>can(key,key==='data'?1:2)).map(([key,title])=><Row key={key} title={title} icon="building" onPress={()=>open(key)}/>)}
        </Card></Section>}
        <Section title="Account">
          <Card pad={false}>
            {home.companies.length > 1 && <><Row icon="swap" iconColor="#A855F7" title="Switch company" sub={`${home.companies.length} companies`} onPress={() => router.push('/companies')} /><Divider inset={64} /></>}
            {pushSupported && <><Row icon="bell" title="Phone notifications" onPress={() => router.push('/alerts')} /><Divider inset={64} /></>}
            <Row icon="lock" title="Change password" onPress={() => open('password')} />
            <Divider inset={64} />
            <Row icon="logout" title="Sign out" danger onPress={confirmSignOut} chevron={false} />
          </Card>
        </Section>

        <Text v="caption" tone="ink3" style={{ textAlign: 'center', marginTop: space.sm }}>
          Zentra {version}
        </Text>
      </Screen>
    </>
  );
}
