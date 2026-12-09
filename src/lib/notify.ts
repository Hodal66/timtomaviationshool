import nodemailer from "nodemailer";
import { smtpOptions } from "./smtp";
import { db } from "./db";
import { SITE } from "./site";
import { livetext, render } from "./templates";

/** The school's sender and staff inbox. Sending needs the Gmail app password in SMTP_PASS; without it messages are recorded as not sent. */
const FROM_ADDR = process.env.EMAIL_FROM_ADDRESS?.trim() || "timtomaviationschool@gmail.com";
const STAFF_INBOX = process.env.STAFF_ALERT_EMAIL?.trim() || FROM_ADDR;
export const emailConfigured = () => !!process.env.SMTP_PASS;

function transport() { return nodemailer.createTransport(smtpOptions(process.env, FROM_ADDR)); }

/** Rwandan numbers: 0788..., +250788... and 250788... all become 250788... for wa.me links. */
export function waNumber(phone: string | null | undefined) {
  const d = (phone ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("250")) return d;
  if (d.startsWith("0") && d.length === 10) return "250" + d.slice(1);
  return d;
}
export const waLink = (phone: string | null | undefined, text: string) => { const n = waNumber(phone); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null; };

export async function sendEmail(to: string, subject: string, text: string) {
  await transport().sendMail({ from: `${SITE.name} <${FROM_ADDR}>`, replyTo: FROM_ADDR, to, subject, text });
}

export type Msg = { template: string; subject: string; text: string; /** Values for the placeholders of an edited template (event-specific ones). */ vars?: Record<string, string> };
const sign = `\n\n${SITE.name}\n${SITE.phoneDisplay} · ${SITE.address}`;
const trackUrl = (ref: string) => `${SITE.url}/track?ref=${ref}`;
const money = (n: number, c: string) => `${c} ${n.toLocaleString("en-US")}`;

type A = { id: string; fullName: string; email: string | null; phone: string | null; reference: string | null; programme: { name: string }; intake: { label: string }; branch: { name: string }; session: string };
const first = (a: A) => a.fullName.split(" ")[0];

/** Message copy per event. One English text is used for both email and WhatsApp. */
export const COPY = {
  submitted: (a: A): Msg => ({ template: "submitted", subject: `We received your application ${a.reference}`,
    text: `Hello ${first(a)},\n\nThank you for applying to ${a.programme.name}. Your reference is ${a.reference}.\nPlacement requested: ${a.branch.name}, ${a.session === "WEEKDAY" ? "weekday" : "weekend"} schedule, ${a.intake.label} intake.\n\nFollow your application, upload documents and see payment details here:\n${trackUrl(a.reference!)}${sign}` }),
  docMissing: (a: A, kind: string): Msg => ({ template: "doc_missing", subject: `Please send your ${kind} (${a.reference})`, vars: { kind },
    text: `Hello ${first(a)},\n\nWe could not accept your "${kind}" for ${a.programme.name}. Please upload a clear copy here:\n${trackUrl(a.reference!)}${sign}` }),
  invoice: (a: A, ref: string, description: string, amount: number): Msg => ({ template: "invoice", subject: `Invoice ${ref}: ${money(amount, "RWF")}`, vars: { invoiceRef: ref, description, amount: money(amount, "RWF") },
    text: `Hello ${first(a)},\n\nInvoice ${ref}: ${description}, ${money(amount, "RWF")}.\nPlease pay using the reference ${ref}. We confirm the payment before your status changes.\n${trackUrl(a.reference!)}${sign}` }),
  paid: (a: A, ref: string): Msg => ({ template: "paid", subject: `Payment received (${ref})`, vars: { invoiceRef: ref },
    text: `Hello ${first(a)},\n\nWe have confirmed your payment ${ref}. Thank you.\n${trackUrl(a.reference!)}${sign}` }),
  status: (a: A, status: string): Msg => {
    const map: Record<string, [string, string]> = {
      DOCUMENTS_VERIFIED: ["Your documents are verified", "Your documents are verified. Pay any invoice shown on your tracking page using its reference."],
      REGISTRATION_PAID: ["Registration payment confirmed", "Your registration payment is confirmed. Admissions will now make a decision."],
      ADMITTED: ["You have been admitted", `Congratulations, you have been admitted to ${a.programme.name}. Admissions will confirm your class group.`],
      ENROLLED: ["You are enrolled", `You are now enrolled in ${a.programme.name}, starting ${a.intake.label}. Welcome to ${SITE.name}.`],
      REJECTED: ["Update on your application", `Your application for ${a.programme.name} was not admitted. Please contact admissions for guidance.`],
    };
    const [subject, line] = map[status] ?? ["Update on your application", "Your application status has changed."];
    return { template: `status_${status.toLowerCase()}`, subject: `${subject} (${a.reference})`, text: `Hello ${first(a)},\n\n${line}\n${trackUrl(a.reference!)}${sign}` };
  },
  placement: (a: A): Msg => ({ template: "placement", subject: `Your placement was updated (${a.reference})`,
    text: `Hello ${first(a)},\n\nYour placement for ${a.programme.name} is now ${a.branch.name}, ${a.session === "WEEKDAY" ? "weekday" : "weekend"} schedule, ${a.intake.label} intake.\n${trackUrl(a.reference!)}${sign}` }),
};

/** SYS-04: if staff published their own wording for this message, use it. Only built-in messages that have a template here can be changed; everything else is unchanged. */
export const baseVars = (a: A): Record<string, string> => ({ name: first(a), fullName: a.fullName, reference: a.reference ?? "", programme: a.programme.name, branch: a.branch.name, intake: a.intake.label, schedule: a.session === "WEEKDAY" ? "weekday" : "weekend", link: a.reference ? trackUrl(a.reference) : SITE.url, school: SITE.name, signature: sign });
export async function withTemplate(m: Msg, a: A): Promise<Msg> {
  try { const t = await livetext("MESSAGE", m.template); if (!t) return m; const v = { ...baseVars(a), ...(m.vars ?? {}) }; return { ...m, subject: render(t.subject ?? m.subject, v).slice(0, 200), text: render(t.body, v) }; } catch { return m; }
}

/* ---------- the notification engine (NTF) ---------- */
export const CATEGORIES = ["ADMISSION", "PAYMENT", "ATTENDANCE", "LEARNING", "EXAMS", "SUPPORT", "GENERAL"] as const;
/** NTF-11: critical academic and payment notices cannot be turned off. */
export const LOCKED = ["ADMISSION", "PAYMENT", "ATTENDANCE", "EXAMS"];
const MAP: [RegExp, (typeof CATEGORIES)[number]][] = [[/^(submitted|status_|placement|doc_|welcome)/, "ADMISSION"], [/^(invoice|part_paid|paid|payment|reminder)/, "PAYMENT"], [/^(attendance|online_)/, "ATTENDANCE"], [/^(result|appeal|assessment|resource)/, "LEARNING"], [/^(exam|certificate)/, "EXAMS"], [/^(student_service|ticket|request|letter)/, "SUPPORT"]];
export const categoryOf = (template: string) => MAP.find(([re]) => re.test(template))?.[1] ?? "GENERAL";
export type NotifyOpts = { dedupeKey?: string; category?: string };
/** NTF-12: the latest recorded choice. With no record, consent is implied by the contact details the person gave for admissions. */
export async function hasConsent(applicantId: string, channel: "WHATSAPP" | "EMAIL" | "IN_APP"): Promise<boolean> {
  const r = await db.consentRecord.findFirst({ where: { applicantId, channel }, orderBy: { at: "desc" } }); return r ? r.granted : true;
}
export async function setConsent(applicantId: string, channel: "WHATSAPP", granted: boolean, source: string) { await db.consentRecord.create({ data: { applicantId, channel, granted, source: source.slice(0, 80) } }); }
const isDuplicate = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";

/**
 * One message per event per person, on every channel that reaches them:
 *  - in-app (always, unless turned off),
 *  - email (sent now when configured; failures are retried),
 *  - WhatsApp (queued for staff to send from the school's number; needs consent).
 * A dedupeKey makes the call safe to repeat: the same event for the same person is never sent twice (NTF-04).
 * Preferences (NTF-11) switch optional categories off per channel; critical categories always go.
 * Never throws: a failed message must not fail the action that caused it.
 */
export async function notifyApplicant(applicantId: string, build: (a: A) => Msg, o: NotifyOpts = {}) {
  try {
    const a = await db.applicant.findUnique({ where: { id: applicantId }, include: { programme: { select: { name: true } }, intake: { select: { label: true } }, branch: { select: { name: true } } } });
    if (!a || !a.reference) return;
    const m = await withTemplate(build(a as A), a as A); const category = o.category ?? categoryOf(m.template); const locked = LOCKED.includes(category);
    const prefs = await db.notificationPref.findMany({ where: { applicantId, category } }); const on = (ch: string) => locked || (prefs.find((p) => p.channel === ch)?.enabled ?? true);
    const put = async (channel: "IN_APP" | "EMAIL" | "WHATSAPP", to: string, status: "QUEUED" | "SENT" | "SKIPPED", error?: string) => {
      try { return await db.notification.create({ data: { applicantId, channel, template: m.template, to, subject: m.subject, body: m.text, status, error: error ?? null, category, dedupeKey: o.dedupeKey ?? null, ...(status === "SENT" ? { sentAt: new Date() } : {}) } }); } catch (e) { if (isDuplicate(e)) return null; throw e; }
    };
    if (on("IN_APP")) await put("IN_APP", a.email ?? a.phone ?? "app", "SENT");
    if (a.email) {
      if (!on("EMAIL")) await put("EMAIL", a.email, "SKIPPED", "Turned off by the recipient");
      else { const row = await put("EMAIL", a.email, emailConfigured() ? "QUEUED" : "SKIPPED", emailConfigured() ? undefined : "Email is not configured");
        if (row && emailConfigured()) await trySend(row.id, a.email, m.subject, m.text); }
    }
    if (a.phone) {
      if (!on("WHATSAPP")) await put("WHATSAPP", a.phone, "SKIPPED", "Turned off by the recipient");
      else if (!(await hasConsent(applicantId, "WHATSAPP"))) await put("WHATSAPP", a.phone, "SKIPPED", "Consent withdrawn");
      else await put("WHATSAPP", a.phone, "QUEUED");
    }
  } catch { /* notifications are best effort */ }
}
/** NTF-08: one sending attempt, recorded. */
async function trySend(id: string, to: string, subject: string, text: string) {
  try { await sendEmail(to, subject, text); await db.notification.update({ where: { id }, data: { status: "SENT", sentAt: new Date(), error: null, attempts: { increment: 1 }, lastTriedAt: new Date() } }); return true; }
  catch (e) { await db.notification.update({ where: { id }, data: { status: "FAILED", error: (e instanceof Error ? e.message : "Send failed").slice(0, 300), attempts: { increment: 1 }, lastTriedAt: new Date() } }); return false; }
}
export const MAX_ATTEMPTS = 3;
/** NTF-08: failed emails are tried again, at most 3 times in all, waiting longer each time, for up to 3 days. */
export async function retryFailedEmails(now = new Date()) {
  if (!emailConfigured()) return { tried: 0, sent: 0 };
  const rows = await db.notification.findMany({ where: { channel: "EMAIL", status: "FAILED", attempts: { lt: MAX_ATTEMPTS }, createdAt: { gte: new Date(+now - 3 * 864e5) } }, orderBy: { createdAt: "asc" }, take: 50 });
  let tried = 0, sent = 0; for (const r of rows) { if (r.lastTriedAt && +now - +r.lastTriedAt < r.attempts * 15 * 60e3) continue; tried++; if (await trySend(r.id, r.to, r.subject ?? "", r.body)) sent++; }
  return { tried, sent };
}
/** Staff retry one failed email now. */
export async function retryOne(id: string): Promise<string | null> {
  const r = await db.notification.findUnique({ where: { id } }); if (!r || r.channel !== "EMAIL" || r.status !== "FAILED") return "That message is not waiting for a retry."; if (!emailConfigured()) return "Email is not configured.";
  return (await trySend(r.id, r.to, r.subject ?? "", r.body)) ? null : "It failed again. See the reason on the message.";
}
/** NTF-08 / MON-06: counts per channel and result for the last days. */
export async function deliveryStats(days = 7, now = new Date()) {
  const rows = await db.notification.groupBy({ by: ["channel", "status"], where: { createdAt: { gte: new Date(+now - days * 864e5) } }, _count: true }); const read = await db.notification.count({ where: { channel: "IN_APP", readAt: { not: null }, createdAt: { gte: new Date(+now - days * 864e5) } } });
  const out: Record<string, { sent: number; queued: number; failed: number; skipped: number; total: number; read?: number }> = {}; for (const r of rows) { const o = (out[r.channel] ??= { sent: 0, queued: 0, failed: 0, skipped: 0, total: 0 }); o[r.status.toLowerCase() as "sent"] += r._count; o.total += r._count; }
  if (out.IN_APP) out.IN_APP.read = read; return out;
}

/** Plain alert to the school's inbox, for new applications and enquiries. */
export async function alertStaff(subject: string, text: string) {
  if (!emailConfigured()) return;
  try { await sendEmail(STAFF_INBOX, subject, text); } catch { /* best effort */ }
}
