// Talks to the Zentra website's API, signed in with the session token the website gave this phone.

/** The live website. Set EXPO_PUBLIC_WORKSPACE_URL to use another one, such as a local copy. */
export const DEFAULT_SERVER: string = process.env.EXPO_PUBLIC_WORKSPACE_URL || 'https://zentra.holisticgroup.com.au';

/** For what the live website has no API for: Insights, Activity log, webhook addresses and notifications while the app is closed. Off. */
export const SERVER_EXTRAS = process.env.EXPO_PUBLIC_SERVER_EXTRAS === '1';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let server = DEFAULT_SERVER;
let token: string | null = null;
let onSignedOut: (() => void) | null = null;

export const apiConfig = {
  set(s: { server?: string; token?: string | null }) { if (s.server) server = s.server.replace(/\/+$/, ''); if (s.token !== undefined) token = s.token; },
  get authorization() { return token ? 'Bearer ' + token : ''; },
  get server() { return server; },
  onSignedOut(fn: () => void) { onSignedOut = fn; },
};

/** JSON request to the website. Throws ApiError with the website's own message on failure. */
export async function api<T = unknown>(path: string, opts: { method?: string; json?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const session = token;
  let res: Response;
  try {
    res = await fetch(server + path, {
      credentials: 'omit',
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
  if (session !== token) throw new ApiError(409, 'Workspace changed');
  if (res.status === 401 && token) onSignedOut?.();
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Something went wrong (${res.status}).`);
  return data as T;
}

/** Absolute address of a website page or file. */
export const absolute = (path: string) => (path.startsWith('http') ? path : server + path);
