import { test, expect } from "@playwright/test";
import { db, loginStaff, staff } from "./helpers";

test.describe("Demo data clean-up page", () => {
  test("CLN report and guard: the Administrator sees what would go; a wrong phrase deletes nothing; others are sent away", async ({ page, browser }) => {
    const before = await db.applicant.count(); await loginStaff(page, await staff("ADMIN")); await page.goto("/admin/cleanup");
    await expect(page.locator("#cl-report")).toBeVisible(); const refused = await page.locator("#cl-refused").count(); const none = await page.locator("#cl-none").count();
    if (!refused && !none) { await expect(page.locator("#cl-applicants")).toContainText("applicants"); await page.check('input[name="snapshot"]'); await page.fill('input[name="phrase"]', "delete it"); await page.locator("#cl-apply").click(); await expect(page.locator("#cl-err")).toContainText("DELETE DEMO DATA"); }
    expect(await db.applicant.count()).toBe(before); expect(await db.auditLog.count({ where: { action: "demo.cleanup" } })).toBe(0);
    const ctx = await browser.newContext(); const p2 = await ctx.newPage(); await loginStaff(p2, await staff("FINANCE")); await p2.goto("/admin/cleanup"); await expect(p2).toHaveURL(/\/dashboard/); await ctx.close();
  });
});
