import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/**
 * Loads a website API address and keeps it fresh: again whenever the screen comes back into view,
 * and on pull-to-refresh. `path` null means "nothing to load yet".
 */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [refreshing, setRefreshing] = useState(false);
  const live = useRef(path);
  live.current = path;

  const load = useCallback(async (mode: 'quiet' | 'pull' = 'quiet') => {
    if (!path) return;
    if (mode === 'pull') setRefreshing(true);
    try {
      const d = await api<T>(path);
      if (live.current === path) { setData(d); setError(null); }
    } catch (e) {
      if (live.current === path) setError((e as Error).message);
    } finally {
      if (live.current === path) { setLoading(false); setRefreshing(false); }
    }
  }, [path]);

  useEffect(() => { setLoading(!!path); void load(); }, [load, path]);
  // Coming back to a screen (e.g. after editing something) shows the latest.
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) { first.current = false; return; } void load(); }, [load]));

  return { data, setData, error, loading, refreshing, reload: () => load('quiet'), pull: () => load('pull') };
}
