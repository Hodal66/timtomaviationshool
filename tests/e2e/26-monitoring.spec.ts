import { test, expect } from "@playwright/test";
import { db, loginStaff, staff } from "./helpers";

const SECRET = "qa-cron-secret-0123456789";
test.describe.serial("Monitoring (MON)", () => {
  test("MON readiness: refuses without the secret; with it reports health without personal data; the daily job logs a run", async ({ request }) => {
    expect((await request.get("/api/ready")).status()).toBe(403); expect((await request.get("/api/ready", { headers: { authorization: "Bearer guess" } })).status()).toBe(403);
    await db.cronRun.deleteMany({ where: { job: "daily" } }); const ok = await request.get("/api/ready", { headers: { authorization: `Bearer ${SECRET}` } }); expect(ok.status()).toBe(200); const j = await ok.json(); expect(j).toMatchObject({ ok: true, dailyNeverRun: true }); expect(JSON.stringify(j)).not.toMatch(/@|email":/);
    const run = await request.get("/api/cron/reminders", { headers: { authorization: `Bearer ${SECRET}` } }); expect(run.status()).toBe(200); const r = await run.json(); expect(r.ok).toBe(true); expect(r.failed).toEqual([]); expect(await db.cronRun.count({ where: { job: "daily", ok: true } })).toBe(1);
    const after = await (await request.get("/api/ready", { headers: { authorization: `Bearer ${SECRET}` } })).json(); expect(after.dailyNeverRun).toBe(false); expect(after.dailyStale).toBe(false);
  });
  test("MON page: the Administrator sees database, daily job, delivery, data checks and what is not monitored yet; others are sent away", async ({ page, browser }) => {
    await db.payment.create({ data: { amountMinor: 1234, channel: "MTN_MOMO", status: "RECONCILED", reference: "MON-E2E-" + Date.now() } });
    await loginStaff(page, await staff("ADMIN")); await expect(page.locator(".ds-nav")).toContainText("Monitoring"); await page.goto("/monitoring");
    await expect(page.locator("#mon-db")).toContainText("Answering"); await expect(page.locator("#mon-daily")).toContainText("Healthy"); await expect(page.locator("#mon-delivery")).toBeVisible();
    await expect(page.locator('[data-check="reconciled_no_invoice"] .pill')).not.toHaveText("0"); await expect(page.locator('[data-check="unmatched_old"]')).toBeVisible(); await expect(page.locator("#mon-notyet")).toContainText("Offline sync status"); await expect(page.locator("#mon-runs tbody tr")).not.toHaveCount(0);
    const ctx = await browser.newContext(); const p2 = await ctx.newPage(); await loginStaff(p2, await staff("FINANCE")); await p2.goto("/monitoring"); await expect(p2).toHaveURL(/\/dashboard/); await ctx.close();
  });
});
