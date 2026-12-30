import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, View } from 'react-native';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { DeletionPlan } from '@/lib/types';
import { Button, Card, ErrorNote, Field, Screen, Text, tap } from './kit';
import { useTheme } from './theme';

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** Deletes the person's own account. Step 1: password. Step 2: exactly what goes, then the final yes. */
export function DeleteAccount() {
  const { c } = useTheme();
  const { home, signedIn, forget } = useSession();
  const params = useLocalSearchParams<{ email?: string }>();
  const [typed, setTyped] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [plan, setPlan] = useState<DeletionPlan | null>(null);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const email = home?.me.email ?? typed.trim();
  const losesCompany = !!plan?.deletes.length;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); tap('warning'); }
    setBusy(false);
  };
  const check = () => { if (email && password && !busy) void run(async () => setPlan(await api<DeletionPlan>('/api/auth/delete', { json: { email, password } }))); };
  const remove = () => void run(async () => {
    await api('/api/auth/delete', { json: { email, password, confirm: true, companies: plan!.deletes.map((d) => d.id) } });
    tap('success');
    if (Platform.OS !== 'web') Alert.alert('Account deleted', 'Your Zentra account has been deleted.');
    // Signed in: signing out closes this screen and shows the sign-in screen by itself.
    if (signedIn) await forget(); else router.dismissTo('/login');
  });
  const confirm = () => {
    if (Platform.OS === 'web') { remove(); return; }
    Alert.alert('Delete your account?', 'This is permanent and can’t be undone.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Delete account', style: 'destructive', onPress: remove },
    ]);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Screen keyboardShouldPersistTaps="handled">
        {!plan ? (
          <Card style={{ gap: 16 }}>
            <View style={{ gap: 4 }}>
              <Text v="h2">Confirm it’s you</Text>
              <Text v="small" tone="ink2">Enter your password. You’ll see what will be deleted before anything happens.</Text>
            </View>
            {home?.me.email ? <Text v="strong">{home.me.email}</Text>
              : <Field label="Email" value={typed} onChangeText={setTyped} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" placeholder="you@company.com" />}
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={check} placeholder="Your password" />
            {!!error && <ErrorNote text={error} />}
            <Button label="Continue" onPress={check} busy={busy} disabled={!email || !password} />
          </Card>
        ) : (
          <>
            <Card style={{ gap: 12 }}>
              <Text v="h2">What will be deleted</Text>
              <Text v="small" tone="ink2">Your sign-in ({email}), your profile, and your personal to-dos, calendar and mailbox connections.</Text>
              {plan.deletes.map((d) => (
                <View key={d.id} style={{ gap: 2 }}>
                  <Text v="strong" tone="danger">{d.name} and everything in it</Text>
                  <Text v="small" tone="ink2">
                    You’re its only owner, so the whole company is deleted: {many(d.leads, 'lead', 'leads')}, tasks, messages and files.
                    {d.people > 0 ? ` ${many(d.people, 'other person', 'other people')} will lose access. To keep the company, make someone else an owner first.` : ''}
                  </Text>
                </View>
              ))}
              {plan.leaves.map((l) => (
                <View key={l.id} style={{ gap: 2 }}>
                  <Text v="strong">You leave {l.name}</Text>
                  <Text v="small" tone="ink2">The company keeps its leads, tasks and history. Your name stays on notes and calls you logged there.</Text>
                </View>
              ))}
            </Card>
            <Card style={{ gap: 16 }}>
              <Text v="small" tone="ink2">This is permanent and can’t be undone.</Text>
              {losesCompany && <Field label="Type DELETE to confirm" value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} placeholder="DELETE" />}
              {!!error && <ErrorNote text={error} />}
              <Button label="Delete my account" kind="danger" onPress={confirm} busy={busy} disabled={losesCompany && word.trim().toUpperCase() !== 'DELETE'} />
            </Card>
          </>
        )}
        {!signedIn && !plan && <Text v="caption" tone="ink3" style={{ textAlign: 'center' }}>You can delete your account even if your company’s Zentra has stopped.</Text>}
      </Screen>
    </KeyboardAvoidingView>
  );
}
