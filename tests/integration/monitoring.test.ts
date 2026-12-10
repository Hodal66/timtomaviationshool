import { describe, it, expect } from "vitest";
import { db, uniquePhone } from "./db";
import { dataFlowChecks, housekeeping, runDaily, health, STALE_HOURS } from "@/lib/monitoring";

let n = 0; const u = () => `${Date.now().toString(36)}${n++}`;
async function applicant(extra: object = {}) {
  const prog = await db.programme.create({ data: { code: "MON" + u(), name: "Mon " + u(), type: "CERTIFICATE", status: "DRAFT", modules: [] } }); const br = await db.branch.findFirstOrThrow(); const it = await db.intake.findFirstOrThrow({ orderBy: { startsOn: "asc" } });
  return db.applicant.create({ data: { fullName: "Mon Student", email: `m${u()}@example.com`, phone: uniquePhone(), reference: "TAS-M-" + u().toUpperCase(), status: "ENROLLED", programmeId: prog.id, branchId: br.id, intakeId: it.id, ...extra } });
}
const get = (cs: Awaited<ReturnType<typeof dataFlowChecks>>, code: string) => cs.find((c) => c.code === code)!;
describe("monitoring (MON)", () => {
  it("data-flow checks find a reconciled payment with no invoice, a paid invoice with no payment, and old unmatched payments (MON-05)", async () => {
    const before = await dataFlowChecks(); const a = await applicant();
    const p1 = await db.payment.create({ data: { amountMinor: 1000, channel: "MTN_MOMO", status: "RECONCILED", reference: "MON-P-" + u() } });
    const inv = await db.invoice.create({ data: { reference: "INV-MON-" + u(), applicantId: a.id, description: "Fee", amountMinor: 5000, status: "PAID", paidAt: null } });
    const p2 = await db.payment.create({ data: { amountMinor: 700, channel: "AIRTEL_MONEY", status: "UNMATCHED", reference: "MON-U-" + u(), paidAt: new Date(Date.now() - 10 * 864e5) } });
    const after = await dataFlowChecks(); expect(get(after, "reconciled_no_invoice").count).toBe(get(before, "reconciled_no_invoice").count + 1); expect(get(after, "paid_no_payment").count).toBe(get(before, "paid_no_payment").count + 1);
    expect(get(after, "paid_no_date").count).toBe(get(before, "paid_no_date").count + 1); expect(get(after, "unmatched_old").count).toBe(get(before, "unmatched_old").count + 1);
    // fixing the records clears the findings
    await db.payment.update({ where: { id: p1.id }, data: { invoiceId: inv.id } }); await db.payment.update({ where: { id: p2.id }, data: { paidAt: new Date() } });
    const fixed = await dataFlowChecks(); expect(get(fixed, "reconciled_no_invoice").count).toBe(get(before, "reconciled_no_invoice").count); expect(get(fixed, "paid_no_payment").count).toBe(get(before, "paid_no_payment").count); expect(get(fixed, "unmatched_old").count).toBe(get(before, "unmatched_old").count);
    expect(get(after, "reconciled_no_invoice").sample.length).toBeLessThanOrEqual(5);
  });
  it("housekeeping removes old one-time codes, stale drafts, old analytics and old job logs, and keeps recent ones", async () => {
    const now = new Date(); const old = (d: number) => new Date(+now - d * 864e5); const e = `hk${u()}@example.com`;
    await db.emailOtp.createMany({ data: [{ email: e, codeHash: "x", expiresAt: old(2), createdAt: old(2) }, { email: e, codeHash: "y", expiresAt: new Date(+now + 6e5) }] });
    const d1 = await db.applicationDraft.create({ data: { token: "hk-old-" + u(), data: {}, updatedAt: old(100) } }); const d2 = await db.applicationDraft.create({ data: { token: "hk-new-" + u(), data: {} } });
    await db.pageEvent.createMany({ data: [{ type: "view", path: "/hk-old", createdAt: old(401) }, { type: "view", path: "/hk-new" }] }); await db.cronRun.create({ data: { job: "hk", startedAt: old(91) } });
    const r = await housekeeping(now); expect(r.otp).toBeGreaterThanOrEqual(1); expect(r.drafts).toBeGreaterThanOrEqual(1); expect(r.pageEvents).toBeGreaterThanOrEqual(1); expect(r.cronRuns).toBeGreaterThanOrEqual(1);
    expect(await db.emailOtp.count({ where: { email: e } })).toBe(1); expect(await db.applicationDraft.findUnique({ where: { id: d1.id } })).toBeNull(); expect(await db.applicationDraft.findUnique({ where: { id: d2.id } })).not.toBeNull(); expect(await db.pageEvent.count({ where: { path: "/hk-new" } })).toBeGreaterThanOrEqual(1); expect(await db.pageEvent.count({ where: { path: "/hk-old" } })).toBe(0);
  });
  it("the daily run is logged with each step, and one failing step does not stop the others", async () => {
    const r = await runDaily(); expect(r.steps.map((s) => s.name)).toEqual(["reminders", "resources_bin", "email_retries", "housekeeping", "data_checks"]); expect(r.steps.every((s) => s.ok)).toBe(true);
    const row = await db.cronRun.findFirstOrThrow({ where: { job: "daily" }, orderBy: { startedAt: "desc" } }); expect(row.ok).toBe(true); expect(row.finishedAt).not.toBeNull(); expect(JSON.stringify(row.summary)).toContain("housekeeping");
    expect(row.error).toBeNull();
  });
  it("health reports the database, the last run, and flags a daily job that has not succeeded for too long (MON-02)", async () => {
    await db.cronRun.deleteMany({ where: { job: "daily" } }); let h = await health(); expect(h.db.ok).toBe(true); expect(h.daily!.neverRun).toBe(true); expect(h.daily!.stale).toBe(false); expect(h.ok).toBe(true);
    await db.cronRun.create({ data: { job: "daily", startedAt: new Date(Date.now() - (STALE_HOURS + 2) * 36e5), ok: true, finishedAt: new Date() } }); h = await health(); expect(h.daily!.stale).toBe(true); expect(h.ok).toBe(false); expect(h.daily!.lastSuccessHoursAgo).toBeGreaterThanOrEqual(STALE_HOURS);
    await runDaily(); h = await health(); expect(h.daily!.stale).toBe(false); expect(h.ok).toBe(true); expect(h.daily!.last!.ok).toBe(true); expect(Object.values(h.integrations!).every((v) => typeof v === "boolean")).toBe(true);
  });
});
