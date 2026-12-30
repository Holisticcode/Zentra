import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable } from 'react-native';
import { DEFAULT_SERVER } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button, Card, ErrorNote, Field, Screen, Text, tap } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** A new account: the person, and a new empty company they own. */
export default function SignUp() {
  const { c } = useTheme();
  const { signUp } = useSession();
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = !!name.trim() && !!company.trim() && !!email.trim() && password.length >= 10;

  const go = async () => {
    if (!ready || busy) return;
    setBusy(true); setError('');
    try { await signUp({ name: name.trim(), company: company.trim(), email: email.trim(), password }); tap('success'); }
    catch (e) { setError((e as Error).message); tap('warning'); }
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Screen keyboardShouldPersistTaps="handled">
        <Text v="small" tone="ink2">This sets up a new, empty company for you. If your company already uses Zentra, ask your admin to add you instead.</Text>
        <Card style={{ gap: 16 }}>
          <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" autoCapitalize="words" placeholder="Full name" />
          <Field label="Company name" value={company} onChangeText={setCompany} textContentType="organizationName" autoCapitalize="words" placeholder="Your company" />
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" placeholder="you@company.com" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={go} placeholder="Choose a password" hint="At least 10 characters" />
          {!!error && <ErrorNote text={error} />}
          <Button label="Create account" onPress={go} busy={busy} disabled={!ready} />
        </Card>
        <Pressable onPress={() => void WebBrowser.openBrowserAsync(`${DEFAULT_SERVER}/privacy`)} hitSlop={8} accessibilityRole="link" style={{ alignSelf: 'center' }}>
          <Text v="caption" tone="brand">Read the privacy policy</Text>
        </Pressable>
      </Screen>
    </KeyboardAvoidingView>
  );
}
