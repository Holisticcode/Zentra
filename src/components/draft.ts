"use client";
// Unsent notes: what someone has typed but not added yet stays in this browser, so leaving the page
// and coming back (or a reload) doesn't lose it. Nothing is sent to the server until they press Add.
import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspace } from "./workspace";

const PREFIX = "zentra:draft:";
/** Drafts nobody came back to are dropped after two weeks. */
const KEEP_MS = 14 * 86400_000;

function read(key: string): string {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return "";
    const v = JSON.parse(raw) as { text?: string; at?: number };
    if (!v.text || !v.at || Date.now() - v.at > KEEP_MS) { localStorage.removeItem(key); return ""; }
    return v.text;
  } catch { return ""; }
}

function write(key: string, text: string) {
  try {
    if (text.trim()) localStorage.setItem(key, JSON.stringify({ text, at: Date.now() }));
    else localStorage.removeItem(key);
  } catch { /* storage full or blocked: the draft just isn't kept */ }
}

/** Removes every draft kept in this browser (on sign-out). */
export function clearAllDrafts() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch { /* nothing to clear */ }
}

/**
 * A text box value that survives leaving the screen. `scope` names the box, e.g. `task-note:<id>`;
 * drafts are kept per company and per person. Call `clear()` once the note has been added.
 */
export function useDraft(scope: string | null) {
  const ws = useWorkspace();
  const key = scope ? `${PREFIX}${ws.tenantId}:${ws.me.id ?? "me"}:${scope}` : null;
  const [text, setText] = useState("");
  const current = useRef(key);

  useEffect(() => { current.current = key; setText(key ? read(key) : ""); }, [key]);

  const set = useCallback((v: string) => { setText(v); if (current.current) write(current.current, v); }, []);
  // Clears the draft of the box as it was when this was called, even if the person has moved to another one since.
  const clear = useCallback(() => {
    if (key) write(key, "");
    if (current.current === key) setText("");
  }, [key]);

  return [text, set, clear] as const;
}
