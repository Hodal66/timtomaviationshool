import { test, expect } from "@playwright/test";
import bcrypt from "bcryptjs";
import { db, loginStaff, staff } from "./helpers";

test.skip(process.env.OPEN_TEST_MODE === "1", "sign-in is off in open test mode");
test.describe.serial("Audit log and My account (SYS-03)", () => {
  const email = `pw.fin.${Date.now()}@test.local`, OLD = "Old-Finance-Pass-123", NEW = "New-Finance-Pass-456"; let uid = "";
  test.beforeAll(async () => { uid = (await db.user.create({ data: { email, name: "Fiona QA Finance", role: "FINANCE", passwordHash: await bcrypt.hash(OLD, 4) } })).id; });
  test("AUD-01 A staff member changes their own password; wrong current password and weak passwords are refused", async ({ page }) => {
    await loginStaff(page, { email, password: OLD }); await expect(page.locator(".ds-nav")).toContainText("My account"); await expect(page.locator(".ds-nav")).not.toContainText("Audit log"); await page.goto("/account");
    const f = page.locator("#pw-form"); await f.locator("#pw-c").fill("not-my-password"); await f.locator("#pw-n").fill(NEW); await f.locator("#pw-r").fill(NEW); await f.getByRole("button", { name: "Change password" }).click(); await expect(page.locator("p.err")).toContainText("current password is not correct");
    await page.locator("#pw-c").fill(OLD); await page.locator("#pw-n").fill("short"); await page.locator("#pw-r").fill("short"); await page.evaluate(() => document.querySelectorAll("#pw-form input").forEach((i) => i.removeAttribute("minlength"))); await page.getByRole("button", { name: "Change password" }).click(); await expect(page.locator("p.err")).toContainText("at least 12");
    await page.locator("#pw-c").fill(OLD); await page.locator("#pw-n").fill(NEW); await page.locator("#pw-r").fill(NEW); await page.getByRole("button", { name: "Change password" }).click(); await expect(page.locator("#pw-ok")).toContainText("password was changed");
  });
  test("AUD-02 The new password works, the old one no longer does", async ({ page }) => {
    await page.goto("/login"); await page.fill("#email", email); await page.fill("#password", OLD); await page.getByRole("button", { name: "Sign in" }).click(); await expect(page.locator(".err")).toContainText("incorrect");
    await page.fill("#email", email); await page.fill("#password", NEW); await page.getByRole("button", { name: "Sign in" }).click(); await expect(page).toHaveURL(/\/dashboard/);
  });
  test("AUD-03 Only administrators open the audit log; it shows the password change without any password, and other changes", async ({ page, browser }) => {
    await loginStaff(page, { email, password: NEW }); await page.goto("/audit"); await expect(page).toHaveURL(/\/dashboard/); expect((await page.request.get("/audit")).url()).toContain("/dashboard");
    const ctx = await browser.newContext(); const a = await ctx.newPage(); await loginStaff(a, await staff("ADMIN")); await expect(a.locator(".ds-nav")).toContainText("Audit log");
    await a.goto("/admin/users"); const f = a.locator("form", { has: a.getByRole("button", { name: /Add|Create/ }) }).first(); const made = `audit.made.${Date.now()}@test.local`;
    await f.locator("input[name=name]").fill("Audit Made User"); await f.locator("input[name=email]").fill(made); await f.locator("select[name=role]").selectOption("FINANCE"); await f.locator("input[name=password]").fill("Fresh-Account-Pass-77"); await f.getByRole("button", { name: /Add|Create/ }).click(); await a.waitForURL(/ok=1/);
    await a.goto("/audit?q=" + encodeURIComponent("password")); await expect(a.locator("tbody")).toContainText("Fiona QA Finance"); await expect(a.locator("tbody")).toContainText("Changed their own password");
    await a.goto("/audit?entity=User"); await expect(a.locator("tbody")).toContainText("Staff account created with role FINANCE"); const body = await a.content(); expect(body).not.toContain(NEW); expect(body).not.toContain(OLD); expect(body).not.toContain("Fresh-Account-Pass-77");
    expect(await db.auditLog.count({ where: { entityId: uid, action: "account.password" } })).toBe(1); await ctx.close();
  });
});
