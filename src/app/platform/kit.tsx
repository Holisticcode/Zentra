"use client";
import type { ReactNode } from "react";
import { cx } from "@/components/ui";

export const fmtDay = (v: string | Date) => new Date(typeof v === "string" && v.length === 10 ? v + "T00:00:00" : v).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export function ago(v: string | Date | null | undefined) {
  if (!v) return "Never";
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 90) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}

export function validity(daysLeft: number) {
  if (daysLeft < 0) return `Ended ${-daysLeft} ${daysLeft === -1 ? "day" : "days"} ago`;
  if (daysLeft === 0) return "Ends today";
  return `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;
}

export const STATUS = {
  active: { label: "Active", dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400", soft: "bg-emerald-500/10" },
  expiring: { label: "Expiring", dot: "bg-amber-500", text: "text-amber-700 dark:text-amber-400", soft: "bg-amber-500/10" },
  expired: { label: "Expired", dot: "bg-rose-500", text: "text-rose-700 dark:text-rose-400", soft: "bg-rose-500/10" },
  suspended: { label: "Suspended", dot: "bg-slate-400", text: "text-slate-600 dark:text-slate-400", soft: "bg-slate-500/10" },
} as const;
export type StatusKey = keyof typeof STATUS;

export function StatusBadge({ status }: { status: StatusKey }) {
  const s = STATUS[status];
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", s.soft, s.text)}>
      <span className={cx("size-1.5 rounded-full", s.dot)} />{s.label}
    </span>
  );
}

const TONES = {
  violet: "from-[#6D5BF0] to-[#7C3AED]",
  green: "from-[#41B883] to-[#2E9E6B]",
  orange: "from-[#F59E3B] to-[#E8573F]",
  blue: "from-[#4F7DF0] to-[#5468E8]",
  magenta: "from-[#D9468F] to-[#9B3FE0]",
} as const;

/** Gradient stat card. Clickable when onClick is given (filters the table). */
export function StatCard({ tone, label, value, sub, onClick, active }: {
  tone: keyof typeof TONES; label: string; value: ReactNode; sub: string; onClick?: () => void; active?: boolean;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick}
      className={cx("relative overflow-hidden rounded-[22px] bg-gradient-to-br p-4 text-left sm:p-5 text-white shadow-[0_10px_30px_-12px_rgb(60_40_150/0.45)] transition-transform",
        TONES[tone], onClick && "hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#5B47E0]", active && "ring-3 ring-white/80 ring-offset-2 ring-offset-canvas")}>
      <span aria-hidden className="pointer-events-none absolute -right-8 -top-10 size-36 rounded-full bg-white/14" />
      <span className="relative block text-[11px] font-semibold uppercase tracking-[0.12em] text-white/90 sm:text-[12px]">{label}</span>
      <span className="relative mt-1 block text-[30px] font-semibold sm:text-[38px] leading-tight tracking-tight tnum">{value}</span>
      <span className="relative block text-[13px] text-white/85 sm:text-[14px]">{sub}</span>
    </Tag>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[30px] font-semibold tracking-tight">{title}</h1>
        <p className="mt-0.5 text-[15px] text-ink-2">{sub}</p>
      </div>
      {action}
    </div>
  );
}

export function PillButton({ children, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className={cx("inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-r from-[#3E5C86] to-[#5B47E0] px-5 text-[15px] font-semibold text-white shadow-[0_8px_20px_-8px_rgb(62_92_134/0.7)] transition hover:brightness-110 disabled:opacity-50", className)}>
      {children}
    </button>
  );
}

export function Panel({ title, sub, children, actions, className }: { title?: string; sub?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cx("overflow-hidden rounded-[22px] border border-line bg-surface", className)}>
      {title && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[16px] font-semibold">{title}</h2>
            {sub && <p className="mt-0.5 text-[13px] text-ink-2">{sub}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}
