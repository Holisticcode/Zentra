"use client";
import { useEffect, useMemo, useState } from "react";
import { Building2, KeyRound, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Avatar, Button, Input, Label, Modal, Select, Toggle, api, cx, useToast } from "@/components/ui";
import { OneTimeSecret } from "@/components/OneTimeSecret";
import { useFmt } from "@/components/workspace";
import type { MasterItem, Role, TeamMember } from "@/db/schema";
import { Panel } from "./SettingsView";

const COLORS = ["#5B47E0", "#0EA5E9", "#8B5CF6", "#F59E0B", "#10B981", "#EF4444", "#EC4899", "#64748B"];
type Secret = { who: string; email: string | null; password: string };
type Draft = Partial<TeamMember> & { access?: string };

export function EmployeesTab({ team, roles, masters, seats, me, onChange }: {
  team: TeamMember[]; roles: Role[]; masters: MasterItem[]; seats: { used: number; max: number }; me: { id: string | null; role: string }; onChange: () => void;
}) {
  const [edit, setEdit] = useState<Draft | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [companiesFor, setCompaniesFor] = useState<TeamMember | null>(null);
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const toast = useToast();
  const fmt = useFmt();
  const canOwner = me.role === "owner" || me.id === null;
  const full = seats.used >= seats.max;
  const nameOf = (id: string | null | undefined) => masters.find((m) => m.id === id)?.name;
  const accessOf = (m: TeamMember) => (m.role === "owner" ? "Owner" : roles.find((r) => r.id === m.roleId)?.name ?? "No role");
  const depts = masters.filter((m) => m.kind === "department");

  const shown = useMemo(() => team.filter((m) => {
    if (dept && m.departmentId !== dept) return false;
    const s = q.trim().toLowerCase();
    return !s || [m.name, m.email, m.phone, m.employeeCode, nameOf(m.designationId)].some((v) => v?.toLowerCase().includes(s));
  }), [team, q, dept]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (m: Draft, quiet = false, companies: CompanyChange[] = []) => {
    try {
      const r = await api<{ id: string; password: string | null; linkedExisting: boolean }>("/api/team", { method: "POST", json: m });
      // Then the other companies they should (or should no longer) be able to open.
      const failed: string[] = [];
      for (const c of companies) {
        try { await api(`/api/team/${r.id}/companies`, { method: "POST", json: { tenantId: c.id, access: c.access } }); }
        catch (e) { failed.push(`${c.name}: ${(e as Error).message}`); }
      }
      if (r.password) setSecret({ who: m.name ?? "them", email: m.email ?? null, password: r.password });
      else if (r.linkedExisting) toast(`${m.name} already has a Zentra sign-in, so they use their current password.`);
      else if (!quiet) toast(companies.length && !failed.length ? `Saved. Access updated in ${companies.length} other ${companies.length === 1 ? "company" : "companies"}` : "Saved");
      if (failed.length) toast(failed.join(" · "), "error");
      onChange();
      return true;
    } catch (e) { toast((e as Error).message, "error"); return false; }
  };
  const reset = async (m: TeamMember) => {
    if (!confirm(`Make a new password for ${m.name}? Their current password stops working, in every company they sign in to.`)) return;
    try { const r = await api<{ password: string }>(`/api/team/${m.id}/password`, { method: "POST" }); setSecret({ who: m.name, email: m.email, password: r.password }); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const remove = async (m: TeamMember) => {
    if (!confirm(`Remove ${m.name}? Their leads become unassigned${m.canLogin ? " and they can no longer sign in" : ""}.`)) return;
    try { await api(`/api/team?id=${m.id}`, { method: "DELETE" }); onChange(); toast("Removed"); }
    catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <Panel
      title="Employees"
      sub="Everyone in the company. Switch on sign-in to give someone their own login; their role decides what they can see. New Meta and Google leads go to people with “Gets leads” on, fewest open leads first."
      actions={
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-[13px] font-semibold tnum">{seats.used} of {seats.max} logins</p>
            <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-surface-2">
              <div className={cx("h-full rounded-full", full ? "bg-amber-500" : "bg-brand")} style={{ width: `${Math.min(100, (seats.used / seats.max) * 100)}%` }} />
            </div>
          </div>
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setEdit({ canLogin: !full, active: true, color: COLORS[team.length % COLORS.length] })}>Add employee</Button>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <label className="relative min-w-52 flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <span className="sr-only">Search employees</span>
          <Input className="pl-8" placeholder="Search name, email, code" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Select aria-label="Department" className="!w-48" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">All departments</option>
          {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-surface-2 text-[12px] font-medium text-ink-2">
            <tr><th className="px-4 py-2.5">Employee</th><th className="px-3">Department</th><th className="px-3">Access</th><th className="px-3">Sign-in</th><th className="px-3">Gets leads</th><th className="px-3"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((m) => {
              const self = m.id === me.id;
              const locked = m.role === "owner" && !canOwner;
              return (
                <tr key={m.id} className="hover:bg-surface-2/50">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <Avatar name={m.name} color={m.color} size={34} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{m.name}{self && <span className="ml-1.5 text-xs font-normal text-ink-3">(you)</span>}{m.employeeCode && <span className="ml-1.5 text-xs font-normal text-ink-3">#{m.employeeCode}</span>}</p>
                        <p className="truncate text-xs text-ink-3">{[nameOf(m.designationId), m.email, m.phone].filter(Boolean).join(" · ") || "No details"}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 text-ink-2">{nameOf(m.departmentId) ?? "—"}<span className="block text-xs text-ink-3">{nameOf(m.shiftId) ?? ""}</span></td>
                  <td className="px-3">
                    <span className={cx("rounded-full px-2 py-0.5 text-xs font-medium", m.role === "owner" ? "bg-brand-soft text-brand-ink" : "bg-surface-2 text-ink-2")}>{accessOf(m)}</span>
                  </td>
                  <td className="px-3">
                    <div className="flex items-center gap-2">
                      <Toggle checked={m.canLogin} onChange={(v) => !self && !locked && save({ ...m, canLogin: v })} label={`${m.name} can sign in`} />
                      <span className="text-xs text-ink-3">{m.canLogin ? (m.lastLoginAt ? fmt.date(m.lastLoginAt) : "not yet") : ""}</span>
                    </div>
                  </td>
                  <td className="px-3"><Toggle checked={m.active} onChange={(v) => save({ ...m, active: v }, true)} label={`${m.name} gets new leads`} /></td>
                  <td className="px-3">
                    <div className="flex justify-end">
                      {!locked && <Button variant="ghost" size="sm" onClick={() => setEdit({ ...m, access: m.role === "owner" ? "owner" : m.roleId ?? "" })} aria-label={`Edit ${m.name}`} title="Edit"><Pencil size={14} /></Button>}
                      {m.canLogin && !self && me.id && <Button variant="ghost" size="sm" onClick={() => setCompaniesFor(m)} aria-label={`Companies ${m.name} can open`} title="Company access"><Building2 size={14} /></Button>}
                      {m.canLogin && !self && !locked && <Button variant="ghost" size="sm" onClick={() => reset(m)} aria-label={`New password for ${m.name}`} title="New password"><KeyRound size={14} /></Button>}
                      {!self && !locked && <Button variant="ghost" size="sm" onClick={() => remove(m)} aria-label={`Remove ${m.name}`} title="Remove"><Trash2 size={14} /></Button>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-2">{team.length ? "No one matches." : "No employees yet."}</td></tr>}
          </tbody>
        </table>
      </div>

      {edit && (
        <EmployeeModal draft={edit} roles={roles} masters={masters} team={team} canOwner={canOwner} self={edit.id === me.id}
          onClose={() => setEdit(null)} onSave={async (d, cos) => { if (await save(d, false, cos)) setEdit(null); }} />
      )}
      {companiesFor && <CompanyAccessModal member={companiesFor} onClose={() => setCompaniesFor(null)} />}
      {secret && <OneTimeSecret open onClose={() => setSecret(null)} title={`Sign-in for ${secret.who}`} who={secret.who} email={secret.email} password={secret.password} signInUrl={`${window.location.origin}/login`} />}
    </Panel>
  );
}

function EmployeeModal({ draft, roles, masters, team, canOwner, self, onClose, onSave }: {
  draft: Draft; roles: Role[]; masters: MasterItem[]; team: TeamMember[]; canOwner: boolean; self: boolean; onClose: () => void; onSave: (d: Draft, companies: CompanyChange[]) => void;
}) {
  const member = roles.find((r) => r.name === "Member")?.id ?? roles[0]?.id ?? "";
  const [f, setF] = useState<Draft>({ access: draft.access ?? member, ...draft });
  const [companies, setCompanies] = useState<CompanyRow[] | null>(null);
  const roleName = f.access === "owner" ? null : roles.find((r) => r.id === f.access)?.name ?? null;
  const submit = () => onSave(f, f.canLogin && !self ? companyChanges(companies) : []);
  const set = (k: keyof Draft, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const list = (kind: string) => masters.filter((m) => m.kind === kind && (m.active || m.id === (f as Record<string, unknown>)[`${kind}Id`]));
  const opt = (kind: string, key: keyof Draft, label: string) => (
    <div><Label>{label}</Label>
      <Select value={(f[key] as string) ?? ""} onChange={(e) => set(key, e.target.value || null)}>
        <option value="">—</option>
        {list(kind).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </Select>
    </div>
  );
  return (
    <Modal open onClose={onClose} title={draft.id ? `Edit ${draft.name}` : "Add employee"} width={600}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.name?.trim() || (f.canLogin && !f.email?.trim())} onClick={submit}>{draft.id ? "Save" : "Add employee"}</Button></>}>
      <form className="grid gap-3.5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div><Label>Name</Label><Input autoFocus value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} /></div>
        <div><Label hint="optional">Employee code</Label><Input value={f.employeeCode ?? ""} onChange={(e) => set("employeeCode", e.target.value)} /></div>
        <div><Label hint={f.canLogin ? "used to sign in" : "optional"}>Email</Label><Input type="email" value={f.email ?? ""} onChange={(e) => set("email", e.target.value)} /></div>
        <div><Label hint="optional">Mobile</Label><Input value={f.phone ?? ""} onChange={(e) => set("phone", e.target.value)} /></div>
        {opt("designation", "designationId", "Designation")}
        {opt("department", "departmentId", "Department")}
        {opt("shift", "shiftId", "Shift")}
        <div><Label>Reports to</Label>
          <Select value={f.managerId ?? ""} onChange={(e) => set("managerId", e.target.value || null)}>
            <option value="">—</option>
            {team.filter((m) => m.id !== f.id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </div>
        <div><Label hint="what they can see">Access</Label>
          <Select value={f.access ?? ""} disabled={self} onChange={(e) => set("access", e.target.value)}>
            {(canOwner || f.access === "owner") && <option value="owner">Owner — everything</option>}
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </div>
        <div><Label hint="optional">Joined on</Label><Input type="date" value={f.joinedOn ?? ""} onChange={(e) => set("joinedOn", e.target.value || null)} /></div>
        <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm"><Toggle checked={!!f.canLogin} onChange={(v) => !self && set("canLogin", v)} label="Can sign in" /> Can sign in</label>
          <label className="flex items-center gap-2 text-sm"><Toggle checked={f.active !== false} onChange={(v) => set("active", v)} label="Gets new leads" /> Gets new leads</label>
          <div className="flex items-center gap-1.5">
            {COLORS.map((c) => (
              <button type="button" key={c} aria-label={`Colour ${c}`} onClick={() => set("color", c)} className="size-5 rounded-full"
                style={{ background: c, boxShadow: f.color === c ? `0 0 0 2px var(--surface), 0 0 0 4px ${c}` : undefined }} />
            ))}
          </div>
        </div>
        {f.canLogin && !self && <CompanyPicker memberId={draft.id && draft.canLogin ? draft.id : undefined} roleName={roleName} rows={companies} setRows={setCompanies} />}
        <button hidden />
      </form>
    </Modal>
  );
}

type CompanyAccess = { id: number; name: string; current: boolean; canOwner: boolean; access: string | null; roles: { id: string; name: string }[]; seatsLeft: number };
type CompanyChange = { id: number; name: string; access: string | null };
type CompanyRow = CompanyAccess & { on: boolean; pick: string };

/** Your other companies as checkboxes, each with the role this person gets there. */
function CompanyPicker({ memberId, roleName, rows, setRows }: { memberId?: string; roleName: string | null; rows: CompanyRow[] | null; setRows: (r: CompanyRow[]) => void }) {
  useEffect(() => {
    const url = memberId ? `/api/team/${memberId}/companies` : "/api/team/companies";
    api<{ companies: CompanyAccess[] }>(url).then((r) => setRows(r.companies.filter((c) => !c.current).map((c) => {
      const same = c.roles.find((x) => x.name === roleName) ?? c.roles.find((x) => x.name === "Member") ?? c.roles[0];
      return { ...c, on: !!c.access, pick: c.access ?? same?.id ?? "" };
    }))).catch(() => setRows([]));
  }, [memberId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows?.length) return null;
  const upd = (id: number, p: Partial<CompanyRow>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-1.5 text-[13px] font-medium">Companies they can open</legend>
      <p className="mb-2 text-[12.5px] text-ink-2">One sign-in for all of them. Each company keeps its own role for this person, which that company&apos;s admin can change later.</p>
      <ul className="divide-y divide-line rounded-xl border border-line">
        <li className="flex items-center gap-3 px-3 py-2 text-sm">
          <input type="checkbox" checked disabled className="size-4 accent-[var(--brand)]" aria-label="This company" />
          <span className="flex-1 font-medium">This company</span><span className="text-[12.5px] text-ink-3">Access set above</span>
        </li>
        {rows.map((c) => {
          const full = !c.access && c.seatsLeft === 0;
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <label className="flex min-w-0 flex-1 items-center gap-3">
                <input type="checkbox" checked={c.on} disabled={full && !c.on} onChange={(e) => upd(c.id, { on: e.target.checked })} className="size-4 accent-[var(--brand)]" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{c.name}</span>
                  {full && <span className="block text-[12px] text-amber-700 dark:text-amber-400">No sign-ins left on its licence</span>}
                </span>
              </label>
              <Select aria-label={`Role in ${c.name}`} className="!h-9 !w-44" value={c.pick} disabled={!c.on || (c.access === "owner" && !c.canOwner)} onChange={(e) => upd(c.id, { pick: e.target.value })}>
                {(c.canOwner || c.access === "owner") && <option value="owner">Owner (everything)</option>}
                {c.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
/** What to send for the companies whose access changed. */
const companyChanges = (rows: CompanyRow[] | null): CompanyChange[] =>
  (rows ?? []).flatMap((c) => {
    const want = c.on ? c.pick : null;
    return want === c.access ? [] : [{ id: c.id, name: c.name, access: want }];
  });

/** Which companies this person can open, limited to companies you manage too. */
function CompanyAccessModal({ member, onClose }: { member: TeamMember; onClose: () => void }) {
  const [rows, setRows] = useState<CompanyAccess[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const toast = useToast();
  useEffect(() => {
    api<{ companies: CompanyAccess[] }>(`/api/team/${member.id}/companies`).then((r) => setRows(r.companies)).catch((e) => toast((e as Error).message, "error"));
  }, [member.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = async (c: CompanyAccess, access: string) => {
    setBusy(c.id);
    try {
      const r = await api<{ companies: CompanyAccess[] }>(`/api/team/${member.id}/companies`, { method: "POST", json: { tenantId: c.id, access } });
      setRows(r.companies);
      toast(access ? `${member.name} can open ${c.name}` : `${member.name} no longer has access to ${c.name}`);
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(null); }
  };
  return (
    <Modal open onClose={onClose} title={`Companies ${member.name} can open`} width={560}
      footer={<Button onClick={onClose}>Done</Button>}>
      <p className="mb-4 text-sm text-ink-2">
        They sign in once and switch between these companies from the company menu. Each company has its own role for them, and they only ever see the company they have open. You can only give access to companies you manage.
      </p>
      {!rows ? <p className="py-6 text-center text-sm text-ink-3">Loading…</p> : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {rows.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-sm font-semibold text-brand-ink">{c.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.name}{c.current && <span className="ml-1.5 text-xs font-normal text-ink-3">(this company)</span>}</p>
                <p className="text-xs text-ink-3">{c.access ? "Has access" : c.seatsLeft > 0 ? `${c.seatsLeft} sign-in${c.seatsLeft === 1 ? "" : "s"} left on the licence` : "No sign-ins left on the licence"}</p>
              </div>
              {c.current ? <span className="text-xs text-ink-3">Change with Edit</span> : (
                <Select className="w-44" value={c.access ?? ""} disabled={busy === c.id || (c.access === "owner" && !c.canOwner)}
                  aria-label={`Access to ${c.name}`} onChange={(e) => change(c, e.target.value)}>
                  <option value="">No access</option>
                  {(c.canOwner || c.access === "owner") && <option value="owner">Owner — everything</option>}
                  {c.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
              )}
            </li>
          ))}
          {rows.length <= 1 && <li className="px-4 py-6 text-center text-sm text-ink-2">You only manage this company. Ask the platform admin to add you to another company first.</li>}
        </ul>
      )}
    </Modal>
  );
}
