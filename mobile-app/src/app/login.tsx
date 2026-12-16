import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEFAULT_SERVER } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button, ErrorNote, Field, Text, tap } from '@/ui/kit';
import { alpha, radius, useTheme } from '@/ui/theme';

export default function Login() {
  const { c } = useTheme();
  const { signIn } = useSession();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [server, setServer] = useState(DEFAULT_SERVER);
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // When the keyboard would cover the box being typed in, the page moves up just enough to show it.
  const page = useRef<ComponentRef<typeof ScrollView>>(null), pass = useRef<ComponentRef<typeof TextInput>>(null), scrolled = useRef(0);
  const reveal = () => setTimeout(() => {
    const keyboard = Keyboard.metrics();
    if (keyboard) TextInput.State.currentlyFocusedInput()?.measureInWindow((_x, y, _w, h) => {
      const hidden = y + h + 24 - keyboard.screenY;
      if (hidden > 0) page.current?.scrollTo({ y: scrolled.current + hidden });
    });
  }, 100);
  useEffect(() => { const s = Keyboard.addListener('keyboardDidShow', reveal); return () => s.remove(); }, []);

  const go = async () => {
    if (!email.trim() || !password) return;
    setBusy(true); setError('');
    try { await signIn(email, password, server); tap('success'); }
    catch (e) { setError((e as Error).message); tap('warning'); }
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <ScrollView ref={page} onScroll={(e) => { scrolled.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={16} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        {/* Brand panel: the mark on soft rings of the brand colour. */}
        <View style={{ backgroundColor: c.brand, paddingTop: insets.top + 56, paddingBottom: 72, paddingHorizontal: 28, overflow: 'hidden', borderBottomLeftRadius: 36, borderBottomRightRadius: 36 }}>
          <View style={{ position: 'absolute', width: 360, height: 360, borderRadius: 180, backgroundColor: alpha('#FFFFFF', 0.08), top: -120, right: -140 }} />
          <View style={{ position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: alpha('#FFFFFF', 0.07), bottom: -90, left: -60 }} />
          <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 22 }}>
            <Image source={require('@/assets/images/zentra-mark.png')} style={{ width: 44, height: 44 }} contentFit="contain" accessibilityLabel="Zentra" />
          </View>
          <Text v="hero" tone="onBrand">Zentra</Text>
          <Text v="body" tone="onBrand" style={{ opacity: 0.85, marginTop: 4, fontStyle: 'italic' }}>Holistic lead tracking</Text>
        </View>

        <View style={{ marginTop: -40, marginHorizontal: 20, backgroundColor: c.surface, borderRadius: radius.xl, padding: 22, gap: 16,
          shadowColor: '#11162F', shadowOpacity: 0.1, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 4 }}>
          <View style={{ gap: 4 }}>
            <Text v="title">Sign in</Text>
            <Text v="small" tone="ink2">Use the email and password you use on the Zentra website.</Text>
          </View>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => pass.current?.focus()} placeholder="you@company.com" />
          <Field {...{ ref: pass }} onFocus={reveal} label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={go} placeholder="Your password" />
          {!!error && <ErrorNote text={error} />}
          <Button label="Sign in" onPress={go} busy={busy} disabled={!email.trim() || !password} />
          <Pressable onPress={() => setAdvanced((a) => !a)} hitSlop={8} style={{ alignSelf: 'center' }}>
            <Text v="caption" tone="ink3">{advanced ? 'Hide server' : 'Using a different Zentra address?'}</Text>
          </Pressable>
          {advanced && <Field label="Zentra address" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" />}
        </View>
        <Text v="caption" tone="ink3" style={{ textAlign: 'center', marginTop: 24, marginBottom: insets.bottom + 24, paddingHorizontal: 32 }}>
          Forgot your password? Ask your company admin to reset it.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
