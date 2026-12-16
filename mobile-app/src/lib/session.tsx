// Signed-in state. The session token lives in the phone's secure storage (Keychain on iPhone, Keystore on Android).
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { api, apiConfig, DEFAULT_SERVER } from './api';
import { clearAllDrafts } from './drafts';
import { phone } from './phone';
import type { Home } from './types';
import { extras } from './website';

const KEY = 'zentra.session';
type Saved = { server: string; token: string };

// Secure storage isn't available on web (used only for previews); fall back to the browser's storage there.
const store = {
  async get() { try { const v = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY); return v ? (JSON.parse(v) as Saved) : null; } catch { return null; } },
  async set(v: Saved | null) {
    try {
      if (Platform.OS === 'web') { if (v) globalThis.localStorage?.setItem(KEY, JSON.stringify(v)); else globalThis.localStorage?.removeItem(KEY); return; }
      if (v) await SecureStore.setItemAsync(KEY, JSON.stringify(v)); else await SecureStore.deleteItemAsync(KEY);
    } catch { /* nothing to do */ }
  },
};

type Session = {
  ready: boolean; signedIn: boolean; home: Home | null; server: string;
  signIn: (email: string, password: string, server?: string) => Promise<void>;
  signOut: () => Promise<void>;
  switchCompany: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
  can: (perm: string, min?: number) => boolean;
  /** Keeps the unread count current between refreshes. */
  setUnread: (n: number) => void;
};
const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [home, setHome] = useState<Home | null>(null);

  const signOut = useCallback(async () => {
    if (saved) api('/api/auth/logout', { json: { pushToken: phone.token } }).catch(() => {});
    apiConfig.set({ token: null }); await store.set(null); setSaved(null); setHome(null); clearAllDrafts();
  }, [saved]);
  useEffect(() => { apiConfig.onSignedOut(() => { void signOut(); }); }, [signOut]);

  const refresh = useCallback(async () => {
    const h = await api<Home>('/api/mobile/home'), same = (old: Home | null) => old?.company.id === h.company.id;
    // Form choices and the currency come from other addresses. Keep the last ones until they're here.
    setHome((old) => (old && same(old) ? { ...h, lists: old.lists, company: { ...h.company, currency: old.company.currency, locale: old.company.locale } } : h));
    extras(h).then((x) => setHome((old) => (old && same(old) ? { ...old, lists: x.lists, company: { ...old.company, ...x.money } } : old)), () => {});
  }, []);

  useEffect(() => {
    (async () => {
      const s = await store.get();
      if (s) {
        apiConfig.set(s); setSaved(s);
        try { await refresh(); } catch { /* offline or signed out: the screens show it */ }
      }
      setReady(true);
    })();
  }, [refresh]);

  const signIn = useCallback(async (email: string, password: string, srv?: string) => {
    const server = (srv?.trim() || DEFAULT_SERVER).replace(/\/+$/, '');
    apiConfig.set({ server, token: null });
    const r = await api<{ token: string }>('/api/auth/login', { json: { email: email.trim(), password } });
    const s = { server, token: r.token };
    apiConfig.set(s); await store.set(s); setSaved(s);
    await refresh();
  }, [refresh]);

  const switchCompany = useCallback(async (id: number) => {
    const r = await api<{ token: string }>('/api/auth/switch', { json: { tenantId: id } });
    const s = { server: apiConfig.server, token: r.token };
    setHome(null); apiConfig.set(s); await store.set(s); setSaved(s); clearAllDrafts();
    await refresh();
  }, [refresh]);

  const setUnread = useCallback((n: number) => setHome((h) => (h && h.counts.unread !== n ? { ...h, counts: { ...h.counts, unread: n } } : h)), []);

  const value = useMemo<Session>(() => ({
    ready, signedIn: !!saved, home, server: saved?.server ?? DEFAULT_SERVER, signIn, signOut, switchCompany, refresh, setUnread,
    can: (perm, min = 1) => !!home && (home.me.isOwner || (home.me.perms[perm] ?? 0) >= min),
  }), [ready, saved, home, signIn, signOut, switchCompany, refresh, setUnread]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}
