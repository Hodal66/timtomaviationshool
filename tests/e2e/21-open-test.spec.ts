import { test, expect } from "@playwright/test";

/** Runs only when the server was started with OPEN_TEST_MODE=1. The normal suite checks the opposite (sign-in stays on). */
const open = process.env.OPEN_TEST_MODE === "1";
test.describe("Open test mode", () => {
  test.skip(!open, "needs OPEN_TEST_MODE=1");
  test("OPEN-01 /login goes straight to the dashboard, with a clear warning banner", async ({ page }) => {
    await page.goto("/login"); await expect(page).toHaveURL(/\/dashboard/); await expect(page.locator("#open-test-banner")).toContainText("Open test mode: sign-in is off"); await expect(page.locator("#open-test-banner")).toContainText("Administrator");
    await page.goto("/admin/users"); await expect(page.locator("h1")).toBeVisible(); await expect(page).toHaveURL(/\/admin\/users/);
  });
  test("OPEN-02 the role can be switched, and role limits still apply", async ({ page }) => {
    await page.goto("/dashboard"); await page.locator("#open-test-banner").getByRole("link", { name: "Lecturer" }).click(); await expect(page).toHaveURL(/\/dashboard/); await expect(page.locator(".ds-nav")).toContainText("My teaching"); await expect(page.locator(".ds-nav")).not.toContainText("Admissions");
    await expect(page.locator("#open-test-banner")).toContainText("Lecturer"); expect((await page.request.get("/api/lecturers/export")).status()).toBe(403);
    await page.locator("#open-test-banner").getByRole("link", { name: "Finance" }).click(); await expect(page.locator(".ds-nav")).toContainText("Payments");
  });
  test("OPEN-03 an unknown role falls back to administrator", async ({ page }) => { await page.goto("/api/open-test/role?role=SUPERUSER"); await expect(page.locator("#open-test-banner")).toContainText("Administrator"); });
});
test.describe("Sign-in stays on in normal runs", () => {
  test.skip(open, "only when the mode is off");
  test("OPEN-04 the sign-in form shows, dashboards redirect to it, and the test routes do not exist", async ({ page, request }) => {
    await page.goto("/login"); await expect(page.locator("#password")).toBeVisible(); await page.goto("/dashboard"); await expect(page).toHaveURL(/\/login/);
    expect((await request.get("/api/open-test/role?role=ADMIN", { maxRedirects: 0 })).status()).toBe(404);
  });
});
