// Bulk import & export (Config → Import & export).
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { db, savepoint, schema } from "@/db";
import { HttpError } from "./errors";

export const IMPORT_TYPES: Record<string, { label: string; fields: { key: string; label: string; required?: boolean; hint?: string }[] }> = {
  employees: { label: "Employees", fields: [
    { key: "name", label: "Name", required: true }, { key: "email", label: "Email" }, { key: "phone", label: "Phone" }, { key: "employeeCode", label: "Employee code" },
    { key: "designation", label: "Designation" }, { key: "department", label: "Department" }, { key: "shift", label: "Shift" },
    { key: "manager", label: "Reports to", hint: "name or email" }, { key: "role", label: "Role", hint: "Admin, Manager, Member…" }, { key: "joinedOn", label: "Joined on", hint: "YYYY-MM-DD" },
  ] },
  tasks: { label: "Tasks", fields: [
    { key: "title", label: "Task", required: true }, { key: "description", label: "Description" }, { key: "project", label: "Project" },
    { key: "assignees", label: "Assignees", hint: "names or emails, separated by ;" }, { key: "status", label: "Status", hint: "To do, In progress, Review, Done, Closed" },
    { key: "priority", label: "Priority", hint: "Urgent, High, Normal, Low" }, { key: "startDate", label: "Start date" }, { key: "dueDate", label: "Due date" },
  ] },
  master: { label: "Master data", fields: [
    { key: "kind", label: "List", required: true, hint: "department, designation, shift, lead_source, course, task_type, lead_outcome" }, { key: "name", label: "Name", required: true },
  ] },
  revenue: { label: "Revenue", fields: [
    { key: "amount", label: "Amount", required: true }, { key: "receivedOn", label: "Date", hint: "YYYY-MM-DD" }, { key: "reference", label: "Reference / invoice" },
    { key: "email", label: "Lead email" }, { key: "phone", label: "Lead mobile" }, { key: "note", label: "Note" },
  ] },
};

/** Reads an uploaded CSV or Excel file into header + rows. */
export async function parseFile(file: File) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as never);
    const ws = wb.worksheets[0];
    if (!ws) throw new HttpError(400, "That workbook is empty.");
    const text = (v: ExcelJS.CellValue): string => {
      if (v == null) return "";
      if (v instanceof Date) {   // Excel stores wall-clock time; ExcelJS hands it over as UTC
        const p = (n: number) => String(n).padStart(2, "0");
        const t = v.getUTCHours() || v.getUTCMinutes() ? ` ${p(v.getUTCHours())}:${p(v.getUTCMinutes())}` : "";
        return `${v.getUTCFullYear()}-${p(v.getUTCMonth() + 1)}-${p(v.getUTCDate())}${t}`;
      }
      if (typeof v === "object") return "text" in v ? String(v.text) : "result" in v ? String(v.result ?? "") : "richText" in v ? v.richText.map((r) => r.text).join("") : String(v);
      return String(v);
    };
    const all: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => all.push((row.values as ExcelJS.CellValue[]).slice(1).map(text)));
    const [headers = [], ...rest] = all;
    return { headers: headers.map((h) => h.trim()), rows: rest.slice(0, 10000).map((r) => Object.fromEntries(headers.map((h, i) => [h.trim(), (r[i] ?? "").trim()]))) };
  }
  if (name.endsWith(".csv") || file.type.includes("csv") || file.type === "text/plain") {
    const p = Papa.parse<Record<string, string>>(await file.text(), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() });
    return { headers: p.meta.fields ?? [], rows: p.data.slice(0, 10000) };
  }
  throw new HttpError(400, "Upload a .csv or .xlsx file.");
}

const lc = (s?: string) => (s ?? "").trim().toLowerCase();
const isoDate = (v?: string) => {
  if (!v?.trim()) return null;
  const s = v.trim();
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

/** Imports already-mapped rows (keys = field keys). Returns counts and the first few problems. */
export async function importRows(type: string, rows: Record<string, string>[], actorId: string | null) {
  let created = 0, skipped = 0;
  const errors: string[] = [];
  const M = schema.teamMembers, I = schema.masterItems;
  const members = await db.select({ id: M.id, name: M.name, email: M.email }).from(M);
  const findMember = (v: string) => members.find((m) => lc(m.email ?? "") === lc(v) || lc(m.name) === lc(v))?.id ?? null;
  const items = await db.select().from(I);
  const masterId = async (kind: string, name?: string) => {
    if (!name?.trim()) return null;
    const hit = items.find((i) => i.kind === kind && lc(i.name) === lc(name));
    if (hit) return hit.id;
    const [row] = await db.insert(I).values({ kind, name: name.trim(), data: kind === "shift" ? { start: "09:00", end: "18:00", days: [1, 2, 3, 4, 5], grace: 15 } : {} }).returning();
    items.push(row);
    return row.id;
  };

  for (const [i, r] of rows.entries()) {
    try {
      await savepoint(async () => {
        if (type === "master") {
          if (!["department", "designation", "shift", "lead_source", "course", "task_type", "lead_outcome"].includes(lc(r.kind))) throw new Error(`unknown list "${r.kind}"`);
          if (!r.name?.trim()) throw new Error("no name");
          if (items.some((x) => x.kind === lc(r.kind) && lc(x.name) === lc(r.name))) { skipped++; return; }
          await masterId(lc(r.kind), r.name); created++;
        } else if (type === "employees") {
          if (!r.name?.trim()) throw new Error("no name");
          if (r.email && members.some((m) => lc(m.email ?? "") === lc(r.email))) { skipped++; return; }
          const roles = await db.select().from(schema.roles);
          const role = roles.find((x) => lc(x.name) === lc(r.role || "Member")) ?? roles.find((x) => x.name === "Member");
          const [m] = await db.insert(M).values({
            name: r.name.trim(), email: r.email?.trim().toLowerCase() || null, phone: r.phone || null, employeeCode: r.employeeCode || null,
            designationId: await masterId("designation", r.designation), departmentId: await masterId("department", r.department), shiftId: await masterId("shift", r.shift),
            managerId: r.manager ? findMember(r.manager) : null, roleId: role?.id ?? null, joinedOn: isoDate(r.joinedOn), canLogin: false,
          }).returning({ id: M.id, name: M.name, email: M.email });
          members.push(m); created++;
        } else if (type === "tasks") {
          if (!r.title?.trim()) throw new Error("no task name");
          const P = schema.projects;
          let projectId: string | null = null;
          if (r.project?.trim()) {
            const [p] = await db.select().from(P).where(sql`lower(${P.name}) = ${lc(r.project)}`);
            projectId = p?.id ?? (await db.insert(P).values({ name: r.project.trim() }).returning())[0].id;
          }
          const status = { "to do": "todo", todo: "todo", "in progress": "in_progress", review: "review", done: "done", closed: "closed" }[lc(r.status)] ?? "todo";
          const priority = ["urgent", "high", "normal", "low"].includes(lc(r.priority)) ? lc(r.priority) : "normal";
          const [t] = await db.insert(schema.tasks).values({ title: r.title.trim(), description: r.description || null, projectId, status, priority, startDate: isoDate(r.startDate), dueDate: isoDate(r.dueDate), createdBy: actorId, closedAt: status === "closed" ? new Date() : null }).returning();
          const ids = [...new Set((r.assignees ?? "").split(/[;,]/).map((x) => x.trim()).filter(Boolean).map(findMember).filter((x): x is string => !!x))];
          if (ids.length) await db.insert(schema.taskAssignees).values(ids.map((memberId) => ({ taskId: t.id, memberId })));
          created++;
        } else if (type === "revenue") {
          const amount = Number(String(r.amount ?? "").replace(/[^\d.-]/g, ""));
          if (!Number.isFinite(amount) || !amount) throw new Error("no amount");
          const C = schema.contacts;
          const conds = [r.email ? sql`lower(${C.email}) = ${lc(r.email)}` : undefined, r.phone ? sql`right(regexp_replace(coalesce(${C.phone},''),'\\D','','g'),9) = ${r.phone.replace(/\D/g, "").slice(-9)}` : undefined].filter(Boolean);
          const [c] = conds.length ? await db.select({ id: C.id, ownerId: C.ownerId }).from(C).where(sql.join(conds as never[], sql` or `)).limit(1) : [];
          await db.insert(schema.revenue).values({ amount: amount.toFixed(2), receivedOn: isoDate(r.receivedOn) ?? new Date().toISOString().slice(0, 10), reference: r.reference || null, note: r.note || null, contactId: c?.id ?? null, memberId: c?.ownerId ?? null, source: "import" });
          created++;
        } else throw new HttpError(400, "Unknown import type");
      });
    } catch (e) {
      if (e instanceof HttpError) throw e;
      skipped++;
      if (errors.length < 10) errors.push(`Row ${i + 2}: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
    }
  }
  return { created, skipped, errors };
}

const fmt = (d: Date | null | undefined) => (d ? d.toISOString().replace("T", " ").slice(0, 16) : "");

/** Rows for an export. */
export async function exportRows(type: string, from?: string, to?: string): Promise<Record<string, unknown>[]> {
  const M = schema.teamMembers;
  const people = await db.select().from(M);
  const items = await db.select().from(schema.masterItems);
  const pname = (id: string | null) => people.find((p) => p.id === id)?.name ?? "";
  const iname = (id: string | null) => items.find((p) => p.id === id)?.name ?? "";
  const roles = await db.select().from(schema.roles);
  if (type === "employees") return people.map((p) => ({
    Name: p.name, Email: p.email ?? "", Phone: p.phone ?? "", "Employee code": p.employeeCode ?? "", Designation: iname(p.designationId), Department: iname(p.departmentId),
    Shift: iname(p.shiftId), "Reports to": pname(p.managerId), Role: p.role === "owner" ? "Owner" : roles.find((r) => r.id === p.roleId)?.name ?? "", "Can sign in": p.canLogin ? "Yes" : "No",
    "Joined on": p.joinedOn ?? "", "Last sign-in": fmt(p.lastLoginAt),
  }));
  if (type === "master") return items.map((i) => ({ List: i.kind, Name: i.name, Active: i.active ? "Yes" : "No", Details: Object.keys(i.data).length ? JSON.stringify(i.data) : "" }));
  if (type === "tasks") {
    const T = schema.tasks;
    const rows = await db.select({ t: T, project: schema.projects.name }).from(T).leftJoin(schema.projects, eq(schema.projects.id, T.projectId));
    const ass = await db.select().from(schema.taskAssignees);
    const time = await db.execute<{ task_id: string; sec: number }>(sql`select task_id, sum(extract(epoch from (coalesce(ended_at, now()) - started_at)))::int sec from zentra_time_entries group by task_id`);
    return rows.map(({ t, project }) => ({
      Task: t.title, Project: project ?? "", Assignees: ass.filter((a) => a.taskId === t.id).map((a) => pname(a.memberId)).join("; "), Status: t.status, Priority: t.priority,
      "Start date": t.startDate ?? "", "Due date": t.dueDate ?? "", "Hours tracked": ((time.rows.find((x) => x.task_id === t.id)?.sec ?? 0) / 3600).toFixed(2),
      "Created by": pname(t.createdBy), Created: fmt(t.createdAt), Closed: fmt(t.closedAt),
    }));
  }
  const range = (col: typeof schema.calls.startedAt | typeof schema.contacts.createdAt) => and(from ? gte(col, new Date(from)) : undefined, to ? lt(col, new Date(new Date(to).getTime() + 86400000)) : undefined);
  if (type === "calls") {
    const CL = schema.calls;
    const rows = await db.select({ c: CL, lead: schema.contacts.fullName }).from(CL).leftJoin(schema.contacts, eq(schema.contacts.id, CL.contactId)).where(range(CL.startedAt));
    return rows.map(({ c, lead }) => ({ When: fmt(c.startedAt), Lead: lead ?? "", Agent: pname(c.memberId), Direction: c.direction, To: c.toNumber ?? "", From: c.fromNumber ?? "", "Duration (s)": c.durationSec, Outcome: c.outcome ?? "", Provider: c.provider, Recording: c.recordingUrl ?? "", Summary: c.summary ?? "" }));
  }
  if (type === "attendance") {
    const A = schema.attendance;
    const rows = await db.select().from(A).where(and(from ? gte(A.day, from) : undefined, to ? sql`${A.day} <= ${to}` : undefined)).orderBy(A.day);
    return rows.map((a) => ({ Date: a.day, Employee: pname(a.memberId), "Signed in": fmt(a.signedInAt), "Signed out": fmt(a.signedOutAt), "Last seen": fmt(a.lastSeenAt), "Worked (h)": (a.workedSec / 3600).toFixed(2), "Away (h)": (a.awaySec / 3600).toFixed(2) }));
  }
  if (type === "revenue") {
    const R = schema.revenue;
    const rows = await db.select({ r: R, lead: schema.contacts.fullName }).from(R).leftJoin(schema.contacts, eq(schema.contacts.id, R.contactId))
      .where(and(from ? gte(R.receivedOn, from) : undefined, to ? sql`${R.receivedOn} <= ${to}` : undefined));
    return rows.map(({ r, lead }) => ({ Date: r.receivedOn, Amount: Number(r.amount), Currency: r.currency ?? "", Lead: lead ?? "", Owner: pname(r.memberId), Reference: r.reference ?? "", Source: r.source, Note: r.note ?? "" }));
  }
  if (type === "contacts") {
    const C = schema.contacts;
    const rows = await db.select().from(C).where(range(C.createdAt));
    return rows.map((c) => ({
      "Contact Name": c.fullName, Mobile: c.phone ?? "", Email: c.email ?? "", "Lead Stage": c.stage, "Outcome Reason": c.outcomeReason ?? "",
      "Next Follow-up": fmt(c.nextFollowUp), "Recent Contact Time": fmt(c.recentContactAt), "Stage Updated": fmt(c.stageUpdatedAt), "Call Attempts": c.callAttempts,
      Source: c.source, "Enquiry Source": c.enquirySource ?? "", Course: c.course ?? "", "When to Start": c.whenToStart ?? "", "Best Time to Call": c.bestTimeToCall ?? "",
      Campus: c.campus ?? "", "Ad Campaign": c.adCampaign ?? "", "Ad Set": c.adSet ?? "", "Ad Name": c.adName ?? "", "Contact Owner": pname(c.ownerId), Created: fmt(c.createdAt),
    }));
  }
  throw new HttpError(400, "Unknown export");
}

export async function toFile(rows: Record<string, unknown>[], format: string, sheet: string) {
  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(sheet.slice(0, 31));
    const cols = Object.keys(rows[0] ?? { "(no rows)": "" });
    ws.columns = cols.map((k) => ({ header: k, key: k, width: Math.min(40, Math.max(12, k.length + 2)) }));
    ws.getRow(1).font = { bold: true };
    rows.forEach((r) => ws.addRow(r));
    return { body: Buffer.from(await wb.xlsx.writeBuffer()), type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ext: "xlsx" };
  }
  return { body: Buffer.from("﻿" + Papa.unparse(rows.length ? rows : [{ "(no rows)": "" }])), type: "text/csv; charset=utf-8", ext: "csv" };
}
