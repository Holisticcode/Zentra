// Notifications while the app is closed. The phone gets an address from Apple or Google, the server keeps it for the
// signed-in person and their open company, and a tap on a notification opens the matching screen.
import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import type * as Package from 'expo-notifications';
import { usePathname } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { api, SERVER_EXTRAS } from './api';
import { openLink } from './links';
import { phone } from './phone';
import { usePresence } from './presence';
import { useSession } from './session';

/** Needs a server that sends them, which the live website doesn't. Expo Go and the web preview can't receive them either. */
export const pushSupported = SERVER_EXTRAS && Platform.OS !== 'web' && !isRunningInExpoGo();

// Loaded only when it's used: in Expo Go on Android, loading it at all stops the app.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- an import can't be conditional
const Notifications = (pushSupported ? require('expo-notifications') : null) as typeof Package;

type Tap = { link?: string | null; company?: number; id?: string | null };
type Prefs = { off?: boolean; quietChat?: boolean; asked?: boolean };
/** ask: never asked · blocked: refused in the phone's settings · allowed: the phone lets Zentra through */
type Permission = 'unknown' | 'ask' | 'blocked' | 'allowed';
type Push = {
  permission: Permission; prefs: Prefs | null;
  /** Why this phone isn't getting any although it is allowed to. */
  problem: 'build' | 'server' | 'offline' | null;
  turnOn: () => Promise<void>;
  change: (p: Prefs) => void;
};
const Ctx = createContext<Push>({ permission: 'unknown', prefs: null, problem: null, turnOn: async () => {}, change: () => {} });
export const usePush = () => useContext(Ctx);

const KEY = 'zentra.push';
const APP_ID = (Platform.OS === 'ios' ? Constants.expoConfig?.ios?.bundleIdentifier : Constants.expoConfig?.android?.package) ?? '';
const tapOf = (n: Package.Notification) => (n.request.content.data ?? {}) as Tap;

// With the app open, notifications still show, except messages in the chat on screen.
let path = '';
if (pushSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const chat = tapOf(n).link?.match(/^\/messages\?c=([\w-]+)/)?.[1];
      const show = !chat || path !== `/chat/${chat}`;
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: true };
    },
  });
}

async function readPermission(): Promise<Permission> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'allowed' : p.canAskAgain ? 'ask' : 'blocked';
}

// Getting an address and giving it up must not overlap, for example when someone signs out and straight back in.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(fn: () => Promise<T>) => { const next = queue.then(fn, fn); queue = next.catch(() => {}); return next; };

export function PushProvider({ children }: { children: ReactNode }) {
  return pushSupported ? <Provider>{children}</Provider> : <>{children}</>;
}

function Provider({ children }: { children: ReactNode }) {
  const { ready, signedIn, home } = useSession();
  const { refresh } = usePresence();
  const pathname = usePathname();
  const [permission, setPermission] = useState<Permission>('unknown');
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [problem, setProblem] = useState<Push['problem']>(null);

  useEffect(() => { path = pathname; }, [pathname]);

  useEffect(() => {
    SecureStore.getItemAsync(KEY).then((v) => setPrefs(v ? JSON.parse(v) as Prefs : {})).catch(() => setPrefs({}));
    if (Platform.OS === 'android') {
      // Android lists these in the phone's settings. They must exist before it asks for permission.
      const high = { importance: Notifications.AndroidImportance.HIGH };
      Notifications.setNotificationChannelAsync('default', { name: 'Tasks, leads and reminders', ...high }).catch(() => {});
      Notifications.setNotificationChannelAsync('messages', { name: 'Messages', ...high }).catch(() => {});
    }
    const check = () => { readPermission().then(setPermission).catch(() => {}); };
    check();
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') check(); }); // back from the phone's settings
    return () => app.remove();
  }, []);

  const change = useCallback((p: Prefs) => setPrefs((old) => {
    const next = { ...old, ...p };
    SecureStore.setItemAsync(KEY, JSON.stringify(next)).catch(() => {});
    return next;
  }), []);

  const turnOn = useCallback(async () => {
    change({ off: false, asked: true });
    if ((await readPermission()) === 'blocked') { await Linking.openSettings(); return; }
    await Notifications.requestPermissionsAsync();
    setPermission(await readPermission());
  }, [change]);

  // Keep the server up to date with this phone. Runs at every start, which also shows the phone is still in use.
  const company = signedIn && home?.me.id ? home.company.id : null;
  const on = permission === 'allowed' && !!prefs && !prefs.off;
  const messages = !prefs?.quietChat;
  useEffect(() => {
    if (company === null || !on) return;
    let live = true, sent = '';
    const send = async (token: string) => {
      if (!live || sent === token) return;
      sent = token; phone.token = token;
      try {
        const r = await api<{ ready: boolean }>('/api/mobile/push', { json: { token, platform: Platform.OS, appId: APP_ID, messages } });
        if (live) setProblem(r.ready ? null : 'server');
      } catch (e) {
        sent = '';
        if (live) setProblem((e as { status?: number }).status === 404 ? 'server' : 'offline');
      }
    };
    const get = () => inTurn(() => Notifications.getDevicePushTokenAsync()).then((t) => send(String(t.data)), () => { if (live) setProblem('build'); });
    void get();
    const changed = Notifications.addPushTokenListener((t) => void send(String(t.data)));
    const app = AppState.addEventListener('change', (s) => { if (s === 'active' && !sent) void get(); }); // it failed before: try again
    return () => { live = false; changed.remove(); app.remove(); };
  }, [company, on, messages]);

  // Signed out, or switched off here: give the address up, so nothing arrives even if the server couldn't be told.
  const stop = ready && !!prefs && (!signedIn || !!prefs.off);
  useEffect(() => {
    if (!stop) return;
    const token = phone.token;
    phone.token = null;
    if (signedIn && token) api('/api/mobile/push', { method: 'DELETE', json: { token } }).catch(() => {});
    inTurn(() => Notifications.unregisterForNotificationsAsync()).catch(() => {});
    if (!signedIn) { Notifications.setBadgeCountAsync(0).catch(() => {}); Notifications.dismissAllNotificationsAsync().catch(() => {}); }
  }, [stop, signedIn]);

  // The number on the app's icon follows the unread count.
  const unread = home?.counts.unread;
  useEffect(() => { if (unread !== undefined) Notifications.setBadgeCountAsync(unread).catch(() => {}); }, [unread]);

  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener(() => refresh());
    return () => sub.remove();
  }, [refresh]);

  const value = useMemo<Push>(() => ({ permission, prefs, problem: on ? problem : null, turnOn, change }), [permission, prefs, problem, on, turnOn, change]);
  return <Ctx.Provider value={value}><Taps />{children}</Ctx.Provider>;
}

/** Opens what a tapped notification is about, also when the tap started the app. */
function Taps() {
  const response = Notifications.useLastNotificationResponse();
  const { signedIn, home, switchCompany, refresh } = useSession();
  const switching = useRef<number | null>(null);

  useEffect(() => {
    if (!response || !signedIn || !home) return; // waits for sign-in and the first load
    const done = () => { switching.current = null; Notifications.clearLastNotificationResponse(); };
    const t = tapOf(response.notification);
    if (t.company && t.company !== home.company.id) {
      if (switching.current === t.company) return;
      if (!home.companies.some((x) => x.id === t.company)) { done(); return; }
      switching.current = t.company;
      switchCompany(t.company).catch(done); // this runs again once the company is open
      return;
    }
    done();
    if (t.id) api('/api/notifications', { json: { ids: [t.id] } }).then(refresh).catch(() => {});
    setTimeout(() => openLink(t.link ?? '/notifications'), 150); // lets the screens for this company appear first
  }, [response, signedIn, home, switchCompany, refresh]);
  return null;
}
