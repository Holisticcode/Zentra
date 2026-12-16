import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/**
 * Loads a website API address and keeps it fresh: again whenever the screen comes back into view,
 * and on pull-to-refresh. `path` null means "nothing to load yet". `opening` is added to the address only
 * until the first answer arrives, for things that should happen once per visit. `get` loads the data some other way;
 * `path` is then only its name.
 */
export function useApi<T>(path: string | null, opening = '', get?: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [refreshing, setRefreshing] = useState(false);
  const live = useRef(path);
  useEffect(() => { live.current = path; }, [path]);
  const [shown, setShown] = useState(path);
  if (shown !== path) { setShown(path); setLoading(!!path); setError(null); }

  const getter = useRef(get);
  useEffect(() => { getter.current = get; });
  const opened = useRef<string | null>(null);
  const load = useCallback((): Promise<void> => {
    if (!path) return Promise.resolve();
    const still = () => live.current === path;
    return (getter.current?.() ?? api<T>(opened.current === path ? path : path + opening))
      .then((d) => { opened.current = path; if (still()) { setData(d); setError(null); } }, (e: unknown) => { if (still()) setError((e as Error).message); })
      .then(() => { if (still()) { setLoading(false); setRefreshing(false); } });
  }, [path, opening]);

  useEffect(() => { void load(); }, [load]);
  // Coming back to a screen (e.g. after editing something) shows the latest.
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) { first.current = false; return; } void load(); }, [load]));

  return { data, setData, error, loading, refreshing, reload: load, pull: () => { if (path) setRefreshing(true); return load(); } };
}
