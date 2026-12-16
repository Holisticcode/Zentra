// Attendance, as on the website: while Zentra is open the phone reports in every 30 seconds, and the server builds
// the day's sign-in, worked and away time from that. The reply carries the running task timer and unread counts.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Keyboard, View } from 'react-native';
import { api } from './api';
import { useSession } from './session';

const EVERY = 30_000;
const IDLE = 5 * 60_000; // no touches for this long counts as away

export type RunningTimer = { taskId: string; title: string; startedAt: string };
type Reply = { timer?: RunningTimer | null; unreadMessages: number; unreadNotifications: number };
type Presence = { timer: RunningTimer | null; unreadMessages: number; refresh: () => void };
const Ctx = createContext<Presence>({ timer: null, unreadMessages: 0, refresh: () => {} });
export const usePresence = () => useContext(Ctx);

let lastTouch = Date.now();
let wake: (() => void) | null = null;
/** Call on any sign of use. Coming back from "away" reports in straight away. */
export function touched() {
  const away = Date.now() - lastTouch > IDLE;
  lastTouch = Date.now();
  if (away) wake?.();
}
/** Put on a view to notice every touch inside it without taking the touch. A pop-up window needs its own. */
export const noticeTouches = { onStartShouldSetResponderCapture: () => { touched(); return false; } };

export function PresenceProvider({ children }: { children: ReactNode }) {
  const { signedIn, home, setUnread } = useSession();
  const company = signedIn && home?.me.id ? home.company.id : null;
  const [last, setLast] = useState<{ company: number; timer: RunningTimer | null; unreadMessages: number } | null>(null);

  const beat = useCallback((leaving = false) => {
    if (company === null) return;
    const state = leaving || Date.now() - lastTouch > IDLE ? 'idle' : 'active';
    api<Reply>('/api/presence', { json: { state } })
      .then((r) => { setLast({ company, timer: r.timer ?? null, unreadMessages: r.unreadMessages }); setUnread(r.unreadNotifications); })
      .catch(() => { /* offline: the next one catches up */ });
  }, [company, setUnread]);

  useEffect(() => {
    if (company === null) return;
    const open = () => AppState.currentState !== 'background';
    wake = beat;
    if (open()) beat();
    const every = setInterval(() => { if (open()) beat(); }, EVERY);
    // Leaving the app counts as away, like a hidden browser tab. "inactive" is only a glance at another screen.
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'background') beat(true);
      else if (s === 'active') { lastTouch = Date.now(); beat(); }
    });
    const keys = Keyboard.addListener('keyboardDidShow', touched);
    return () => { wake = null; clearInterval(every); app.remove(); keys.remove(); };
  }, [beat, company]);

  // Must stay the same between replies: screens call it from effects, and a new one each time would loop.
  const refresh = useCallback(() => beat(), [beat]);
  const mine = last?.company === company ? last : null;
  const value = useMemo<Presence>(() => ({ timer: mine?.timer ?? null, unreadMessages: mine?.unreadMessages ?? 0, refresh }), [mine, refresh]);
  return <Ctx.Provider value={value}><View style={{ flex: 1 }} {...noticeTouches}>{children}</View></Ctx.Provider>;
}
