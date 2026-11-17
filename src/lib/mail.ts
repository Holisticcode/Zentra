import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { simpleParser, type AddressObject } from "mailparser";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError } from "./errors";
import { open, seal } from "./secretbox";
import type { Me } from "./auth";

const MA = schema.mailAccounts, MM = schema.mailMessages, C = schema.contacts;
type Account = typeof MA.$inferSelect;

export const PRESETS: Record<string, { imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; note: string }> = {
  gmail: { imapHost: "imap.gmail.com", imapPort: 993, smtpHost: "smtp.gmail.com", smtpPort: 465, note: "Use a Google app password (Google Account → Security → 2-Step Verification → App passwords)." },
  outlook: { imapHost: "outlook.office365.com", imapPort: 993, smtpHost: "smtp.office365.com", smtpPort: 587, note: "Your Microsoft 365 admin must allow IMAP/SMTP for this mailbox." },
  zoho: { imapHost: "imap.zoho.com", imapPort: 993, smtpHost: "smtp.zoho.com", smtpPort: 465, note: "Use a Zoho app-specific password if two-factor sign-in is on." },
  hostinger: { imapHost: "imap.hostinger.com", imapPort: 993, smtpHost: "smtp.hostinger.com", smtpPort: 465, note: "Use the mailbox password from hPanel." },
};

function imapClient(a: Pick<Account, "imapHost" | "imapPort" | "imapSecure" | "username">, password: string) {
  const c = new ImapFlow({ host: a.imapHost, port: a.imapPort, secure: a.imapSecure, auth: { user: a.username, pass: password }, logger: false, socketTimeout: 60_000, greetingTimeout: 15_000 });
  // A dropped or idle connection emits "error"; without a listener Node would crash the whole server.
  c.on("error", (e: Error) => console.error("[mail] connection:", e.message));
  return c;
}
function smtp(a: Pick<Account, "smtpHost" | "smtpPort" | "smtpSecure" | "username">, password: string) {
  return nodemailer.createTransport({ host: a.smtpHost, port: a.smtpPort, secure: a.smtpSecure, auth: { user: a.username, pass: password }, connectionTimeout: 15_000 });
}

/** Saves this person's mailbox after checking both IMAP and SMTP sign-in work. */
export async function saveAccount(me: Me, b: Record<string, unknown>) {
  if (!me.id) throw new HttpError(400, "Support sessions can't connect a mailbox.");
  const [existing] = await db.select().from(MA).where(eq(MA.memberId, me.id));
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter your email address.");
  const a = {
    email, displayName: String(b.displayName ?? "").trim() || me.name,
    imapHost: String(b.imapHost ?? "").trim(), imapPort: Number(b.imapPort) || 993, imapSecure: b.imapSecure !== false,
    smtpHost: String(b.smtpHost ?? "").trim(), smtpPort: Number(b.smtpPort) || 465, smtpSecure: b.smtpSecure !== false && Number(b.smtpPort) !== 587,
    username: String(b.username ?? "").trim() || email,
  };
  if (!a.imapHost || !a.smtpHost) throw new HttpError(400, "Enter the IMAP and SMTP servers.");
  const password = typeof b.password === "string" && b.password && !b.password.startsWith("••••") ? b.password : existing ? open(existing.passwordEnc) : "";
  if (!password) throw new HttpError(400, "Enter the mailbox password.");

  const client = imapClient(a, password);
  try { await client.connect(); await client.logout(); }
  catch (e) { throw new HttpError(400, `Couldn't sign in to ${a.imapHost}: ${(e as Error & { responseText?: string }).responseText ?? (e as Error).message}`); }
  try { await smtp(a, password).verify(); }
  catch (e) { throw new HttpError(400, `Receiving works, but sending through ${a.smtpHost} failed: ${(e as Error).message}`); }

  const values = { ...a, passwordEnc: seal(password), memberId: me.id, active: true, lastError: null };
  if (existing) {
    const changedBox = existing.imapHost !== a.imapHost || existing.username !== a.username;
    await db.update(MA).set({ ...values, ...(changedBox ? { syncState: {} } : {}) }).where(eq(MA.id, existing.id));
    if (changedBox) await db.delete(MM).where(eq(MM.accountId, existing.id));
    return existing.id;
  }
  const [row] = await db.insert(MA).values(values).returning({ id: MA.id });
  return row.id;
}

const addrs = (a?: AddressObject | AddressObject[]) => (Array.isArray(a) ? a : a ? [a] : []).flatMap((x) => x.value.map((v) => (v.address ?? "").toLowerCase())).filter(Boolean);
const clip = (s: string | undefined | null, n: number) => (s ? (s.length > n ? s.slice(0, n) : s) : null);

/** Pulls new messages from Inbox and Sent. First sync takes the last 30 days (max 300 per folder). */
export async function syncAccount(acc: Account) {
  const client = imapClient(acc, open(acc.passwordEnc));
  const state = { ...acc.syncState };
  let added = 0;
  try {
    await client.connect();
    const boxes = await client.list();
    const sent = boxes.find((b) => b.specialUse === "\\Sent")?.path ?? boxes.find((b) => /^(sent|sent items|sent messages|inbox\.sent)$/i.test(b.path))?.path;
    for (const [label, path] of [["INBOX", "INBOX"], ["Sent", sent]] as const) {
      if (!path) continue;
      const lock = await client.getMailboxLock(path);
      try {
        const box = client.mailbox;
        if (!box || typeof box === "boolean") continue;
        const uv = String(box.uidValidity);
        const prev = state[label];
        let range: string | number[];
        if (prev && prev.uidValidity === uv) range = `${prev.lastUid + 1}:*`;
        else {
          const found = await client.search({ since: new Date(Date.now() - 30 * 86400000) }, { uid: true });
          const list = (found || []).sort((x, y) => x - y).slice(-300);
          if (!list.length) { state[label] = { uidValidity: uv, lastUid: Math.max(0, Number(box.uidNext) - 1) }; continue; }
          range = list;
        }
        let maxUid = prev && prev.uidValidity === uv ? prev.lastUid : 0;
        for await (const msg of client.fetch(range as never, { uid: true, flags: true, source: true }, { uid: true })) {
          if (prev && prev.uidValidity === uv && msg.uid <= prev.lastUid) continue;
          maxUid = Math.max(maxUid, msg.uid);
          if (!msg.source || msg.source.length > 15 * 1024 * 1024) continue;
          const p = await simpleParser(msg.source);
          const from = p.from?.value[0];
          const to = addrs(p.to), cc = addrs(p.cc);
          const others = label === "INBOX" ? [from?.address?.toLowerCase() ?? ""] : [...to, ...cc];
          const [contact] = others.filter(Boolean).length
            ? await db.select({ id: C.id }).from(C).where(sql`lower(${C.email}) in ${others.filter(Boolean)}`).limit(1) : [];
          const refs = Array.isArray(p.references) ? p.references : p.references ? [p.references] : [];
          const values = {
            accountId: acc.id, memberId: acc.memberId, folder: label, uid: msg.uid,
            messageId: p.messageId ?? null, inReplyTo: p.inReplyTo ?? null, threadKey: refs[0] ?? p.inReplyTo ?? p.messageId ?? null,
            fromAddr: from?.address?.toLowerCase() ?? null, fromName: from?.name || null, toAddrs: to, ccAddrs: cc,
            subject: clip(p.subject, 500), sentAt: p.date ?? new Date(), snippet: clip((p.text ?? "").replace(/\s+/g, " ").trim(), 200),
            textBody: clip(p.text, 200_000), htmlBody: clip(typeof p.html === "string" ? p.html : null, 500_000),
            hasAttachments: (p.attachments?.length ?? 0) > 0, seen: msg.flags?.has("\\Seen") ?? false, contactId: contact?.id ?? null,
          };
          // A message we sent from Zentra is stored straight away with a temporary uid; claim it.
          if (label === "Sent" && values.messageId) {
            const [local] = await db.select({ id: MM.id }).from(MM).where(and(eq(MM.accountId, acc.id), eq(MM.folder, "Sent"), eq(MM.messageId, values.messageId), lt(MM.uid, 0)));
            if (local) { await db.update(MM).set({ uid: msg.uid }).where(eq(MM.id, local.id)); continue; }
          }
          const [row] = await db.insert(MM).values(values).onConflictDoNothing().returning({ id: MM.id });
          if (row) {
            added++;
            if (contact && label === "INBOX" && prev) await db.insert(schema.activities).values({ contactId: contact.id, type: "email", actor: values.fromName ?? values.fromAddr ?? "Email", title: `Email received: ${values.subject ?? "(no subject)"}`, detail: values.snippet });
          }
        }
        state[label] = { uidValidity: uv, lastUid: maxUid };
      } finally { lock.release(); }
    }
    await client.logout();
    await db.update(MA).set({ syncState: state, lastSyncAt: new Date(), lastError: null }).where(eq(MA.id, acc.id));
  } catch (e) {
    await db.update(MA).set({ lastSyncAt: new Date(), lastError: (e as Error & { responseText?: string }).responseText ?? (e as Error).message }).where(eq(MA.id, acc.id));
    try { await client.logout(); } catch {}
  }
  return added;
}

/** Sends from this person's mailbox, files a copy in Sent, and logs it on the lead. */
export async function sendFromMailbox(me: Me, b: { to: string; cc?: string; subject: string; body: string; replyTo?: string; contactId?: string }) {
  if (!me.id) throw new HttpError(400, "Support sessions can't send email.");
  const [acc] = await db.select().from(MA).where(eq(MA.memberId, me.id));
  if (!acc) throw new HttpError(400, "Connect your mailbox first (Email → Connect mailbox).");
  const to = b.to.split(/[,;]/).map((x) => x.trim()).filter(Boolean), cc = (b.cc ?? "").split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  if (!to.length || to.some((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x))) throw new HttpError(400, "Check the To address.");
  if (!b.subject?.trim() && !b.body?.trim()) throw new HttpError(400, "Write a subject or a message.");
  let original: typeof MM.$inferSelect | undefined;
  if (b.replyTo) [original] = await db.select().from(MM).where(and(eq(MM.id, b.replyTo), eq(MM.memberId, me.id)));
  const refs = original ? [original.threadKey, original.messageId].filter((x, i, a): x is string => !!x && a.indexOf(x) === i) : [];
  const mail = {
    from: { name: acc.displayName ?? me.name, address: acc.email }, to, cc: cc.length ? cc : undefined,
    subject: b.subject?.trim() || "(no subject)", text: b.body,
    inReplyTo: original?.messageId ?? undefined, references: refs.length ? refs : undefined,
  };
  const raw = await new MailComposer(mail).compile().build();
  // The Message-ID in the message itself — the next sync uses it to recognise this sent copy.
  const messageId = (await simpleParser(raw)).messageId ?? null;
  const password = open(acc.passwordEnc);
  await smtp(acc, password).sendMail({ envelope: { from: acc.email, to: [...to, ...cc] }, raw });

  if (!/gmail\.com$/i.test(acc.smtpHost)) {   // Gmail files sent mail itself
    const client = imapClient(acc, password);
    try {
      await client.connect();
      const boxes = await client.list();
      const sent = boxes.find((x) => x.specialUse === "\\Sent")?.path;
      if (sent) await client.append(sent, raw, ["\\Seen"]);
      await client.logout();
    } catch { try { await client.logout(); } catch {} }
  }
  const [contact] = b.contactId ? await db.select({ id: C.id }).from(C).where(eq(C.id, b.contactId))
    : await db.select({ id: C.id }).from(C).where(sql`lower(${C.email}) in ${to.map((x) => x.toLowerCase())}`).limit(1);
  const [row] = await db.insert(MM).values({
    accountId: acc.id, memberId: me.id, folder: "Sent", uid: -Date.now(), messageId, inReplyTo: original?.messageId ?? null,
    threadKey: refs[0] ?? messageId, fromAddr: acc.email, fromName: acc.displayName, toAddrs: to.map((x) => x.toLowerCase()), ccAddrs: cc,
    subject: mail.subject, sentAt: new Date(), snippet: clip(b.body.replace(/\s+/g, " ").trim(), 200), textBody: b.body, seen: true, contactId: contact?.id ?? null,
  }).returning();
  if (contact) await db.insert(schema.activities).values({ contactId: contact.id, type: "email", actor: me.name, title: `Emailed: ${mail.subject}`, detail: row.snippet });
  return row;
}

export async function listMail(me: Me, f: { folder?: string; q?: string; contact?: string; page?: string }) {
  if (!me.id) return { items: [], account: null };
  const [acc] = await db.select({ id: MA.id, email: MA.email, displayName: MA.displayName, lastSyncAt: MA.lastSyncAt, lastError: MA.lastError, imapHost: MA.imapHost, imapPort: MA.imapPort, smtpHost: MA.smtpHost, smtpPort: MA.smtpPort, username: MA.username })
    .from(MA).where(eq(MA.memberId, me.id));
  const conds = [eq(MM.memberId, me.id)];
  if (f.contact) conds.push(eq(MM.contactId, f.contact));
  else conds.push(eq(MM.folder, f.folder === "Sent" ? "Sent" : "INBOX"));
  if (f.q?.trim()) conds.push(sql`(${MM.subject} ilike ${"%" + f.q.trim() + "%"} or ${MM.fromAddr} ilike ${"%" + f.q.trim() + "%"} or ${MM.snippet} ilike ${"%" + f.q.trim() + "%"})`);
  const items = await db.select({
    id: MM.id, folder: MM.folder, fromAddr: MM.fromAddr, fromName: MM.fromName, toAddrs: MM.toAddrs, subject: MM.subject, sentAt: MM.sentAt,
    snippet: MM.snippet, seen: MM.seen, hasAttachments: MM.hasAttachments, contactId: MM.contactId, contactName: C.fullName, threadKey: MM.threadKey,
  }).from(MM).leftJoin(C, eq(C.id, MM.contactId)).where(and(...conds)).orderBy(desc(MM.sentAt)).limit(100).offset(Math.max(0, (Number(f.page) || 1) - 1) * 100);
  return { items, account: acc ?? null };
}

export async function readMail(me: Me, id: string) {
  const [m] = await db.select().from(MM).where(and(eq(MM.id, id), eq(MM.memberId, me.id ?? "")));
  if (!m) throw new HttpError(404, "Email not found");
  if (!m.seen) await db.update(MM).set({ seen: true }).where(eq(MM.id, id));
  const thread = m.threadKey ? await db.select({ id: MM.id, folder: MM.folder, fromName: MM.fromName, fromAddr: MM.fromAddr, sentAt: MM.sentAt, snippet: MM.snippet })
    .from(MM).where(and(eq(MM.memberId, me.id ?? ""), eq(MM.threadKey, m.threadKey))).orderBy(MM.sentAt) : [];
  return { ...m, thread };
}

/** Background: sync every connected mailbox that hasn't synced for 3 minutes. Runs inside withTenant. */
export async function syncDueMailboxes() {
  const due = await db.select().from(MA).where(and(eq(MA.active, true), sql`coalesce(${MA.lastSyncAt}, 'epoch') < now() - interval '3 minutes'`));
  for (const a of due) await Promise.race([syncAccount(a), new Promise((r) => setTimeout(r, 120_000))]);
}
void inArray;
