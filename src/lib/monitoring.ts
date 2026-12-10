import { db } from "./db";
import { alertStaff, deliveryStats, emailConfigured, retryFailedEmails } from "./notify";
import { sendDueReminders } from "./finance";
import { purgeBin } from "./resources";

const DAY = 864e5;
export const DAILY = "daily";
/** A daily job that has not succeeded for this long is reported as stale (MON-02). */
export const STALE_HOURS = 36;

export type Check = { code: string; label: string; count: number; sample: string[] };
/**
 * MON-05: data-flow checks. Each one counts records that break a rule that should always hold. Read only; nothing is changed.
 * A sample of up to 5 ids is kept so Finance can find them.
 */
export async function dataFlowChecks(now = new Date()): Promise<Check[]> {
  const one = async (code: string, label: string, where: () => Promise<{ id: string }[]>, total?: () => Promise<number>): Promise<Check> => { const rows = await where(); return { code, label, count: total ? await total() : rows.length, sample: rows.slice(0, 5).map((r) => r.id) }; };
  const week = new Date(+now - 7 * DAY);
  const paidNoPayment = { status: "PAID" as const, payments: { none: {} } };
  const reconNoInvoice = { status: "RECONCILED" as const, invoiceId: null };
  const unmatchedOld = { status: "UNMATCHED" as const, paidAt: { lt: week } };
  const enrolledNoRef = { status: { in: ["ADMITTED", "ENROLLED"] as ("ADMITTED" | "ENROLLED")[] }, reference: null };
  const paidNoDate = { status: "PAID" as const, paidAt: null };
  return Promise.all([
    one("reconciled_no_invoice", "Payments marked reconciled that are not linked to an invoice", () => db.payment.findMany({ where: reconNoInvoice, select: { id: true }, take: 5 }), () => db.payment.count({ where: reconNoInvoice })),
    one("paid_no_payment", "Invoices marked paid that have no payment", () => db.invoice.findMany({ where: paidNoPayment, select: { id: true }, take: 5 }), () => db.invoice.count({ where: paidNoPayment })),
    one("paid_no_date", "Invoices marked paid without a payment date", () => db.invoice.findMany({ where: paidNoDate, select: { id: true }, take: 5 }), () => db.invoice.count({ where: paidNoDate })),
    one("unmatched_old", "Payments waiting more than 7 days to be matched", () => db.payment.findMany({ where: unmatchedOld, select: { id: true }, take: 5 }), () => db.payment.count({ where: unmatchedOld })),
    one("admitted_no_reference", "Admitted or enrolled applicants without a reference", () => db.applicant.findMany({ where: enrolledNoRef, select: { id: true }, take: 5 }), () => db.applicant.count({ where: enrolledNoRef })),
  ]);
}

/** Housekeeping: removes data that has served its purpose. Returns what was removed. */
export async function housekeeping(now = new Date()) {
  const [otp, drafts, events, runs] = await Promise.all([
    db.emailOtp.deleteMany({ where: { createdAt: { lt: new Date(+now - 1 * DAY) } } }),
    db.applicationDraft.deleteMany({ where: { updatedAt: { lt: new Date(+now - 90 * DAY) } } }),
    db.pageEvent.deleteMany({ where: { createdAt: { lt: new Date(+now - 400 * DAY) } } }),
    db.cronRun.deleteMany({ where: { startedAt: { lt: new Date(+now - 90 * DAY) } } }),
  ]);
  return { otp: otp.count, drafts: drafts.count, pageEvents: events.count, cronRuns: runs.count };
}

export type StepResult = { name: string; ok: boolean; result?: unknown; error?: string; ms: number };
/** Runs one named step; an error in one step is recorded and never stops the others. */
async function step(name: string, fn: () => Promise<unknown>): Promise<StepResult> {
  const t0 = Date.now(); try { return { name, ok: true, result: await fn(), ms: Date.now() - t0 }; } catch (e) { return { name, ok: false, error: (e instanceof Error ? e.message : "failed").slice(0, 300), ms: Date.now() - t0 }; }
}
/**
 * The consolidated daily job (see vercel.json): payment reminders, recycle-bin purge, email retries, housekeeping and data-flow checks.
 * Every run is logged. If a step fails, or a data-flow check finds a problem, the school's inbox gets one plain alert (MON-08, email only).
 */
export async function runDaily(now = new Date()) {
  const run = await db.cronRun.create({ data: { job: DAILY, startedAt: now } });
  const steps = [
    await step("reminders", () => sendDueReminders()),
    await step("resources_bin", async () => (await purgeBin()).count),
    await step("email_retries", () => retryFailedEmails(now)),
    await step("housekeeping", () => housekeeping(now)),
  ];
  const flow = await step("data_checks", () => dataFlowChecks(now)); steps.push(flow);
  const problems = ((flow.result as Check[] | undefined) ?? []).filter((c) => c.count > 0), failed = steps.filter((s) => !s.ok), ok = failed.length === 0;
  await db.cronRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), ok, summary: JSON.parse(JSON.stringify({ steps: steps.map((s) => ({ name: s.name, ok: s.ok, ms: s.ms, ...(s.ok && s.name !== "data_checks" ? { result: s.result } : {}), ...(s.error ? { error: s.error } : {}) })), problems: problems.map((p) => ({ code: p.code, count: p.count })) })), error: failed.length ? failed.map((f) => `${f.name}: ${f.error}`).join("; ").slice(0, 500) : null } });
  if (failed.length || problems.length) await alertStaff("TAS-One: the daily check needs attention", [...failed.map((f) => `Step failed: ${f.name} (${f.error})`), ...problems.map((p) => `${p.label ?? p.code}: ${p.count}`)].join("\n") + "\n\nSee the Monitoring page for details.");
  return { ok, steps, problems };
}

/** Public-safe facts about what is configured. Never returns a value, only whether it is set. */
export const integrations = () => ({ email: emailConfigured(), cloudinary: !!process.env.CLOUDINARY_URL || !!process.env.CLOUDINARY_API_SECRET, googleMeet: !!(process.env.GOOGLE_SA_EMAIL && process.env.GOOGLE_SA_KEY && process.env.GOOGLE_CALENDAR_USER), cronSecret: !!process.env.CRON_SECRET });

/** MON-01/02/06: one snapshot of how the system is doing. */
export async function health(now = new Date()) {
  const t0 = Date.now(); let dbOk = true; try { await db.$queryRaw`select 1`; } catch { dbOk = false; } const dbMs = Date.now() - t0;
  if (!dbOk) return { ok: false, db: { ok: false, ms: dbMs }, at: now.toISOString() } as const;
  const [last, lastOk, recent, delivery, failedEmails, waQueue, oldestWa, checks] = await Promise.all([
    db.cronRun.findFirst({ where: { job: DAILY }, orderBy: { startedAt: "desc" } }), db.cronRun.findFirst({ where: { job: DAILY, ok: true }, orderBy: { startedAt: "desc" } }),
    db.cronRun.findMany({ where: { job: DAILY }, orderBy: { startedAt: "desc" }, take: 7 }), deliveryStats(1, now),
    db.notification.count({ where: { channel: "EMAIL", status: "FAILED", createdAt: { gte: new Date(+now - 3 * DAY) } } }), db.notification.count({ where: { channel: "WHATSAPP", status: "QUEUED" } }),
    db.notification.findFirst({ where: { channel: "WHATSAPP", status: "QUEUED" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }), dataFlowChecks(now),
  ]);
  const staleHrs = lastOk ? Math.floor((+now - +lastOk.startedAt) / 36e5) : null; const stale = last ? (staleHrs === null || staleHrs >= STALE_HOURS) : false;
  const problems = checks.filter((c) => c.count > 0);
  return { ok: !stale, db: { ok: true, ms: dbMs }, at: now.toISOString(), daily: { neverRun: !last, last: last && { at: last.startedAt.toISOString(), ok: last.ok, error: last.error }, lastSuccessHoursAgo: staleHrs, stale, recent: recent.map((r) => ({ at: r.startedAt.toISOString(), ok: r.ok, error: r.error })) },
    delivery, failedEmails, whatsapp: { queued: waQueue, oldestHours: oldestWa ? Math.floor((+now - +oldestWa.createdAt) / 36e5) : 0 }, checks, problems: problems.length, integrations: integrations() };
}
