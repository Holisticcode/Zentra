"use client";
import clsx from "clsx";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes } from "react";
import { X, Check, AlertCircle } from "lucide-react";
import { initials } from "@/lib/format";
import { stageColor } from "@/lib/constants";

export { clsx as cx };

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  icon?: ReactNode;
};
export function Button({ variant = "secondary", size = "md", icon, className, children, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      className={clsx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:pointer-events-none",
        size === "sm" ? "h-8 px-2.5 text-[13px]" : "h-9 px-3.5 text-sm",
        variant === "primary" && "bg-brand text-white hover:brightness-110 shadow-[inset_0_1px_0_rgb(255_255_255/0.15)]",
        variant === "secondary" && "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2",
        variant === "ghost" && "text-ink-2 hover:text-ink hover:bg-surface-2",
        variant === "danger" && "bg-surface text-danger border border-line hover:bg-red-50 dark:hover:bg-red-950/30",
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({ className, label, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      {...rest}
      className={clsx("inline-flex size-8 items-center justify-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink transition-colors", className)}
    />
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return (
    <input
      {...rest}
      className={clsx(
        "h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-3 outline-none transition focus:border-brand focus:ring-3 focus:ring-brand/15",
        className,
      )}
    />
  );
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...rest}
      className={clsx(
        "h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none transition focus:border-brand focus:ring-3 focus:ring-brand/15",
        className,
      )}
    >
      {children}
    </select>
  );
}

export function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <span className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px] font-medium text-ink">
      {children}
      {hint && <span className="font-normal text-ink-3">{hint}</span>}
    </span>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={clsx("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-brand" : "bg-line-strong")}
    >
      <span className={clsx("absolute left-0 top-0.5 size-4 rounded-full bg-white shadow transition-transform", checked ? "translate-x-4.5" : "translate-x-0.5")} />
    </button>
  );
}

export function Avatar({ name, color, size = 28, className }: { name?: string | null; color?: string | null; size?: number; className?: string }) {
  return (
    <span
      className={clsx("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: color || "#64748B" }}
      title={name ?? undefined}
    >
      {initials(name)}
    </span>
  );
}

/** Deterministic soft color for a contact avatar */
export function hueFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 52%)`;
}

export function StagePill({ stage, className }: { stage: string; className?: string }) {
  const c = stageColor(stage);
  return (
    <span
      className={clsx("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", className)}
      style={{ background: `color-mix(in oklab, ${c} 14%, var(--surface))`, color: `color-mix(in oklab, ${c} 75%, var(--ink))` }}
    >
      <span className="size-1.5 rounded-full" style={{ background: c }} />
      {stage}
    </span>
  );
}

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={clsx("rounded-2xl border border-line bg-surface", className)}>
      {children}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, width = 480 }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-[rgb(10_14_22/0.45)] p-4 pt-[10vh] anim-fade" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="anim-pop w-full rounded-2xl border border-line bg-surface shadow-pop"
        style={{ maxWidth: width }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; tone: "ok" | "error" };
const ToastCtx = createContext<(text: string, tone?: "ok" | "error") => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const n = useRef(0);
  const push = useCallback((text: string, tone: "ok" | "error" = "ok") => {
    const id = ++n.current;
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="anim-pop flex items-center gap-2 rounded-xl bg-ink px-3.5 py-2.5 text-sm text-surface shadow-pop">
            {t.tone === "ok" ? <Check size={15} className="text-emerald-400" /> : <AlertCircle size={15} className="text-red-400" />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- fetch helper ---------- */
export async function api<T = unknown>(url: string, opts: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...init } = opts;
  const res = await fetch(url, {
    ...init,
    headers: json !== undefined ? { "Content-Type": "application/json", ...(init.headers || {}) } : init.headers,
    body: json !== undefined ? JSON.stringify(json) : init.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data as T;
}

/** Fire after any change so open lists refresh. */
export const notifyChanged = () => window.dispatchEvent(new Event("zentra:changed"));
export function useOnChanged(fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const h = () => ref.current();
    window.addEventListener("zentra:changed", h);
    return () => window.removeEventListener("zentra:changed", h);
  }, []);
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <p className="text-[15px] font-semibold">{title}</p>
      {children && <p className="max-w-sm text-sm text-ink-2">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function SourceMark({ source, size = 16 }: { source: string; size?: number }) {
  if (source === "Meta")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-label="Meta" role="img">
        <title>Meta</title>
        <rect width="24" height="24" rx="6" fill="#0866FF" />
        <path d="M4.6 12.4c0-2.6 1.3-4.4 3-4.4 2.7 0 4.6 8 7.6 8 1.6 0 2.6-1.4 2.6-3.6S16.8 8 15.2 8c-3 0-4.9 8-7.6 8-1.7 0-3-1.3-3-3.6Z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    );
  if (source === "Google")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-label="Google Ads" role="img">
        <title>Google Ads</title>
        <rect width="24" height="24" rx="6" fill="var(--surface)" stroke="var(--line)" />
        <path d="M10.3 6.6a2 2 0 0 1 2.7.7l4.5 7.8a2 2 0 1 1-3.4 2l-4.5-7.8a2 2 0 0 1 .7-2.7Z" fill="#4285F4" />
        <path d="M9.6 9.4 6.5 15a2 2 0 1 0 3.4 2l1.9-3.4-2.2-4.2Z" fill="#FBBC04" />
        <circle cx="8.2" cy="16.2" r="2" fill="#34A853" />
      </svg>
    );
  return (
    <span
      className="inline-flex items-center justify-center rounded-[6px] bg-surface-2 text-[9px] font-bold text-ink-2 ring-1 ring-line"
      style={{ width: size, height: size }}
      title={source}
    >
      {source.slice(0, 1)}
    </span>
  );
}
