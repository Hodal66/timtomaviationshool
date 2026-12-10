import { test, expect } from "@playwright/test";
import { db, loginStaff, staff } from "./helpers";

test.describe.serial("Data import (SYS-05)", () => {
  let stamp = 0; let prog = "", br = "", intake = "";
  const H = "fullName,email,phone,programme,branch,intake,session,status,dateOfBirth,guardianName,guardianPhone,educationLevel";
  test.beforeAll(async () => { stamp = Date.now(); const p = await db.programme.findFirstOrThrow({ where: { slug: "personnel-licensing" } }); prog = p.code; br = (await db.branch.findFirstOrThrow()).code; intake = (await db.intake.findFirstOrThrow()).label; });
  test("IMP wizard: problems are listed by line and Import stays disabled; a clean file shows the count and imports without sending messages", async ({ page }) => {
    await loginStaff(page, await staff("ADMIN")); await expect(page.locator(".ds-nav")).toContainText("Data import"); await page.goto("/admin/import");
    const tpl = await page.request.get("/api/admin/import"); expect(tpl.headers()["content-type"]).toContain("text/csv"); expect(await tpl.text()).toContain("fullName,email,phone");
    await expect(page.locator("#import-commit")).toBeDisabled();
    const bad = `${H}\nBad One,not-an-email,0788111222,${prog},${br},${intake},,,,,,\nGood One,imp.good.${stamp}@example.com,0788111223,NOPE,${br},${intake},,,,,,\n`;
    await page.setInputFiles("#import-file", { name: "bad.csv", mimeType: "text/csv", buffer: Buffer.from(bad) }); await page.locator("#import-check").click(); await expect(page.locator("#import-result")).toContainText("problems found"); await expect(page.locator("[data-err]")).toHaveCount(2);
    await expect(page.locator("[data-err]").first()).toContainText("valid email"); await expect(page.locator("#import-commit")).toBeDisabled(); expect(await db.applicant.count({ where: { email: { contains: `imp.good.${stamp}` } } })).toBe(0);
    const good = `${H}\nImport Good ${stamp},imp.good.${stamp}@example.com,0788111223,${prog},${br},${intake},WEEKEND,ENROLLED,2000-01-02,,,\nImport Two ${stamp},imp.two.${stamp}@example.com,0788111224,${prog},${br},${intake},,,,,,\n`;
    await page.setInputFiles("#import-file", { name: "good.csv", mimeType: "text/csv", buffer: Buffer.from(good) }); await page.locator("#import-check").click(); await expect(page.locator("#import-result")).toContainText("2 rows are ready to import"); await expect(page.locator("#import-commit")).toBeEnabled();
    await page.locator("#import-commit").click(); await expect(page.locator("#import-msg")).toContainText("2 people imported"); await expect(page.locator("#import-commit")).toBeDisabled();
    const a = await db.applicant.findMany({ where: { email: { contains: `${stamp}@example.com` }, source: "Import" } }); expect(a.length).toBe(2); expect(await db.notification.count({ where: { applicantId: { in: a.map((x) => x.id) } } })).toBe(0);
    expect(await db.auditLog.count({ where: { action: "import.applicants", summary: { contains: "Imported 2 applicants from good.csv" } } })).toBeGreaterThanOrEqual(1);
    await page.setInputFiles("#import-file", { name: "good.csv", mimeType: "text/csv", buffer: Buffer.from(good) }); await page.locator("#import-check").click(); await expect(page.locator("[data-err]").first()).toContainText("already registered"); await expect(page.locator("#import-commit")).toBeDisabled();
  });
  test("IMP access: only the Administrator; forged requests are refused and save nothing", async ({ page, browser }) => {
    const ctx = await browser.newContext(); const p = await ctx.newPage(); await loginStaff(p, await staff("ADMISSIONS")); await p.goto("/admin/import"); await expect(p).toHaveURL(/\/dashboard/);
    const csv = `${H}\nForged ${stamp},forged.${stamp}@example.com,0788111225,${prog},${br},${intake},,,,,,\n`; const r = await p.request.post("/api/admin/import", { data: { action: "commit", csv } }); expect(r.status()).toBe(403); expect((await p.request.get("/api/admin/import")).status()).toBe(403);
    expect(await db.applicant.count({ where: { email: { contains: `forged.${stamp}` } } })).toBe(0); await ctx.close();
    await loginStaff(page, await staff("ADMIN")); const changed = await page.request.post("/api/admin/import", { data: { action: "commit", csv, hash: "0000000000000000" } }); expect(changed.status()).toBe(409); expect(await db.applicant.count({ where: { email: { contains: `forged.${stamp}` } } })).toBe(0);
  });
});
