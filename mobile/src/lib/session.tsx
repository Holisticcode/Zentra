// Signed-in state. The session token lives in the phone's secure storage (Keychain on iPhone, Keystore on Android).
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { api, apiConfig, DEFAULT_SERVER } from './api';
import { clearAllDrafts } from './drafts';
import type { Home } from './types';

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
  signUp: (b: { name: string; company: string; email: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
  /** Clears this phone after the account itself has been deleted. */
  forget: () => Promise<void>;
  switchCompany: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
  can: (perm: string, min?: number) => boolean;
};
const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [home, setHome] = useState<Home | null>(null);

  const forget = useCallback(async () => {
    apiConfig.set({ token: null }); await store.set(null); setSaved(null); setHome(null); clearAllDrafts();
  }, []);
  const signOut = useCallback(async () => {
    if (saved) api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await forget();
  }, [saved, forget]);
  useEffect(() => { apiConfig.onSignedOut(() => { void signOut(); }); }, [signOut]);

  const refresh = useCallback(async () => { setHome(await api<Home>('/api/mobile/home')); }, []);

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

  const signUp = useCallback(async (b: { name: string; company: string; email: string; password: string }) => {
    apiConfig.set({ server: DEFAULT_SERVER, token: null });
    const r = await api<{ token: string }>('/api/auth/signup', { json: b });
    const s = { server: DEFAULT_SERVER, token: r.token };
    apiConfig.set(s); await store.set(s); setSaved(s);
    await refresh();
  }, [refresh]);

  const switchCompany = useCallback(async (id: number) => {
    const r = await api<{ token: string }>('/api/auth/switch', { json: { tenantId: id } });
    const s = { server: apiConfig.server, token: r.token };
    apiConfig.set(s); await store.set(s); setSaved(s); clearAllDrafts();
    await refresh();
  }, [refresh]);

  const value = useMemo<Session>(() => ({
    ready, signedIn: !!saved, home, server: saved?.server ?? DEFAULT_SERVER, signIn, signUp, signOut, forget, switchCompany, refresh,
    can: (perm, min = 1) => !!home && (home.me.isOwner || (home.me.perms[perm] ?? 0) >= min),
  }), [ready, saved, home, signIn, signUp, signOut, forget, switchCompany, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}
