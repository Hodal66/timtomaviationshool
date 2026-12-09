import { test, expect } from "@playwright/test";
import { db, loginStaff, staff, signIn, uniqueEmail, uniquePhone } from "./helpers";

test.describe.serial("Editable templates (SYS-04)", () => {
  test.beforeAll(async () => { await db.template.deleteMany({}); });
  test("TPL list and editor: staff see every template, preview with sample details, and unknown placeholders are blocked", async ({ page }) => {
    await loginStaff(page, await staff("ADMIN")); await expect(page.locator(".ds-nav")).toContainText("Templates"); await page.goto("/templates");
    await expect(page.locator('[data-tpl="MESSAGE:paid"]')).toContainText("Built-in"); await expect(page.locator('[data-tpl="LETTER:intro"]')).toBeVisible(); await page.locator('[data-tpl="MESSAGE:paid"]').getByRole("link", { name: "Edit" }).click();
    await expect(page.locator("#tpl-preview")).toContainText("We have confirmed your payment INV-TAS-2611-ABCDE"); await page.fill("#tpl-subject", "Thank you {{name}} ({{invoiceRef}})"); await page.fill("#tpl-body", "Dear {{name}}, payment {{invoiceRef}} is confirmed.{{signature}}");
    await expect(page.locator("#tpl-preview")).toContainText("Thank you Aline (INV-TAS-2611-ABCDE)"); await expect(page.locator("#tpl-preview")).toContainText("Dear Aline, payment INV-TAS-2611-ABCDE is confirmed.");
    await page.fill("#tpl-body", "Dear {{name}}, your password is {{password}} and more text."); await expect(page.locator("#tpl-bad")).toContainText("{{password}}"); await expect(page.getByRole("button", { name: "Publish" })).toBeDisabled();
  });
  test("TPL publish: a draft is saved, then published, and the audit log records both; reset returns to the built-in text", async ({ page }) => {
    await loginStaff(page, await staff("ADMIN")); await page.goto("/templates/MESSAGE/paid"); await page.fill("#tpl-subject", "Thank you {{name}} ({{invoiceRef}})"); await page.fill("#tpl-body", "Dear {{name}}, payment {{invoiceRef}} is confirmed.{{signature}}");
    await page.getByRole("button", { name: "Save draft" }).click(); await expect(page.locator("#tpl-msg")).toHaveText("Draft saved."); await page.goto("/templates"); await expect(page.locator('[data-tpl="MESSAGE:paid"]')).toContainText("Unpublished draft");
    await page.locator('[data-tpl="MESSAGE:paid"]').getByRole("link", { name: "Edit" }).click(); await page.locator("#tpl-publish").click(); await expect(page.locator("#tpl-msg")).toContainText("Published"); await expect(page.locator("#tpl-state")).toContainText("Live · v1");
    const rows = await db.auditLog.findMany({ where: { entityId: "MESSAGE:paid" }, orderBy: { at: "asc" } }); expect(rows.map((r) => r.action)).toEqual(["template.save", "template.publish"]);
    page.once("dialog", (d) => d.accept()); await page.getByRole("button", { name: "Use built-in text" }).click(); await expect(page.locator("#tpl-msg")).toHaveText("Back to the built-in text."); expect(await db.template.count({ where: { key: "paid" } })).toBe(0);
  });
  test("TPL letter: the preview PDF opens with sample data for staff only", async ({ page, browser }) => {
    await loginStaff(page, await staff("ACADEMIC")); const r = await page.request.get("/api/templates/letter-preview?draft=1"); expect(r.status()).toBe(200); expect(r.headers()["content-type"]).toBe("application/pdf"); expect((await r.body()).subarray(0, 5).toString()).toBe("%PDF-");
    const ctx = await browser.newContext(); const p2 = await ctx.newPage(); await loginStaff(p2, await staff("ADMISSIONS")); expect((await p2.request.get("/api/templates/letter-preview")).status()).toBe(403); await p2.goto("/templates"); await expect(p2).toHaveURL(/\/dashboard/);
    const forged = await p2.request.post("/api/templates", { data: { action: "publish", kind: "MESSAGE", key: "paid", body: "Pay everything to my account now please thanks.", subject: "Pay now" } }); expect(forged.status()).toBe(403); expect(await db.template.count({ where: { key: "paid" } })).toBe(0);
    const anon = await ctx.newPage(); const st = uniqueEmail(); await signIn(anon.request, st).catch(() => {}); expect((await anon.request.post("/api/templates", { data: { action: "reset", kind: "MESSAGE", key: "paid" } })).status()).toBe(403); void uniquePhone; await ctx.close();
  });
});
