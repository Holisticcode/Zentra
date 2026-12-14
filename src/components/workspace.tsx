"use client";
import { createContext, useCallback, useContext, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { fmtDate, fmtDateTime, isOverdue, isToday } from "@/lib/format";
import { OUTCOME_REASONS } from "@/lib/constants";
import type { TeamMember } from "@/db/schema";

export type Workspace = {
  companyName: string;
  logoDataUrl: string | null;
  brandColor: string;
  timezone: string;
  locale: string;
  team: TeamMember[];
  me: { id: string | null; name: string; email: string | null; role: string; roleName: string; isAdmin: boolean; support: string | null; perms: Record<string, number>; departmentId: string | null };
  /** Master data lists (departments, designations, shifts, lead sources, courses, task types, lead outcomes). */
  masters: { id: string; kind: string; name: string; data: Record<string, unknown>; active: boolean }[];
  currency: string;
  licence: { status: "active" | "expiring" | "expired" | "suspended"; daysLeft: number; validUntil: string; payment: "ok" | "due" | "overdue" | "blocked"; graceLeft: number; payUrl: string };
  /** The company open now, and every company this sign-in can switch to. */
  tenantId: number;
  companies: { id: number; name: string; role: string; blocked: boolean }[];
};

const Ctx = createContext<Workspace | null>(null);
export function WorkspaceProvider({ value, children }: { value: Workspace; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useWorkspace() {
  const w = useContext(Ctx);
  if (!w) throw new Error("WorkspaceProvider missing");
  return w;
}
export function useFmt() {
  const { timezone, locale } = useWorkspace();
  return {
    date: (d?: string | Date | null) => fmtDate(d, timezone, locale),
    dateTime: (d?: string | Date | null) => fmtDateTime(d, timezone, locale),
    overdue: (d?: string | Date | null) => isOverdue(d, timezone),
    today: (d?: string | Date | null) => isToday(d, timezone),
  };
}

/**
 * Outcome reasons to pick from: the company's "Lead outcomes" master data list (the ones in use),
 * or Zentra's built-in list if that's empty. Pass a lead's current outcome to keep it in the list.
 */
export function useOutcomeReasons(current?: string | null) {
  const { masters } = useWorkspace();
  const list = masters.filter((m) => m.kind === "lead_outcome" && m.active).map((m) => m.name);
  const base = list.length ? list : OUTCOME_REASONS;
  return current && !base.includes(current) ? [current, ...base] : base;
}

/** Opens the contact pop-up over whatever page you're on (?contact=id). */
export function useContactPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const open = useCallback(
    (id: string) => {
      const p = new URLSearchParams(params.toString());
      p.set("contact", id);
      router.push(`${pathname}?${p.toString()}`, { scroll: false });
    },
    [router, pathname, params],
  );
  const close = useCallback(() => {
    const p = new URLSearchParams(params.toString());
    p.delete("contact");
    const q = p.toString();
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }, [router, pathname, params]);
  return { open, close, current: params.get("contact") };
}
