// Talks to the Zentra website's API, signed in with the session token the website gave this phone.
import Constants from 'expo-constants';

export const DEFAULT_SERVER: string = (Constants.expoConfig?.extra as { server?: string } | undefined)?.server ?? 'https://zentra.holisticgroup.com.au';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let server = DEFAULT_SERVER;
let token: string | null = null;
let onSignedOut: (() => void) | null = null;

export const apiConfig = {
  set(s: { server?: string; token?: string | null }) { if (s.server) server = s.server.replace(/\/+$/, ''); if (s.token !== undefined) token = s.token; },
  get server() { return server; },
  onSignedOut(fn: () => void) { onSignedOut = fn; },
};

/** JSON request to the website. Throws ApiError with the website's own message on failure. */
export async function api<T = unknown>(path: string, opts: { method?: string; json?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(server + path, {
      method: opts.method ?? (opts.json !== undefined ? 'POST' : 'GET'),
      headers: {
        Accept: 'application/json', 'X-Zentra-App': '1',
        ...(opts.json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined,
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, "Can't reach Zentra. Check your internet connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onSignedOut?.();
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Something went wrong (${res.status}).`);
  return data as T;
}

/** Absolute address of a website page or file. */
export const absolute = (path: string) => (path.startsWith('http') ? path : server + path);
