// Unsent notes: what someone has typed but not added yet is kept while the app is open, so going to
// another screen and coming back doesn't lose it. Nothing is sent to the server until they press Add.
import { useCallback, useEffect, useRef, useState } from 'react';

const drafts = new Map<string, string>();

/** Forget every unsent note (on sign-out or switching company). */
export function clearAllDrafts() { drafts.clear(); }

/** A text box value that survives leaving the screen. `key` names the box, e.g. `task-note:<id>`. */
export function useDraft(key: string | undefined) {
  const [text, setText] = useState(() => (key && drafts.get(key)) || '');
  const current = useRef(key);
  useEffect(() => { current.current = key; }, [key]);
  const [shown, setShown] = useState(key);
  if (shown !== key) { setShown(key); setText((key && drafts.get(key)) || ''); }

  const set = useCallback((v: string) => {
    setText(v);
    const k = current.current;
    if (k) { if (v.trim()) drafts.set(k, v); else drafts.delete(k); }
  }, []);
  // Clears the draft of the box as it was when this was called, even if the person has moved on since.
  const clear = useCallback(() => {
    if (key) drafts.delete(key);
    if (current.current === key) setText('');
  }, [key]);

  return [text, set, clear] as const;
}
