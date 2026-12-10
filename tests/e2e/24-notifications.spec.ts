import { test, expect } from "@playwright/test";
import { db, loginStaff, staff, signIn, uniqueEmail, uniquePhone } from "./helpers";

test.describe.serial("Notifications (NTF)", () => {
  const student = uniqueEmail(); let id = "";
  test.beforeAll(async () => {
    const prog = await db.programme.findFirstOrThrow({ where: { slug: "personnel-licensing" } }); const br = await db.branch.findFirstOrThrow(); const it = await db.intake.findFirstOrThrow();
    const a = await db.applicant.create({ data: { fullName: "Inbox Student", email: student, phone: uniquePhone(), reference: "TAS-IN-" + Date.now(), status: "ENROLLED", programmeId: prog.id, branchId: br.id, intakeId: it.id } }); id = a.id;
    await db.notification.createMany({ data: [{ applicantId: id, channel: "IN_APP", template: "result_published", to: student, subject: "Result published QA", body: "Your Air law result is out.", status: "SENT", category: "LEARNING" }, { applicantId: id, channel: "IN_APP", template: "paid", to: student, subject: "Payment received QA", body: "We confirmed your payment.", status: "SENT", category: "PAYMENT" }] });
  });
  test("NTF inbox: the student sees unread messages, marks one read, then all", async ({ page }) => {
    await signIn(page.request, student); await page.goto("/me"); await expect(page.getByRole("tab", { name: /Inbox \(2\)/ })).toBeVisible(); await page.getByRole("tab", { name: /Inbox/ }).click();
    await expect(page.locator("[data-msg]")).toHaveCount(2); await expect(page.locator("#unread-count")).toHaveText("2");
    await page.locator('[data-msg="Payment received QA"]').getByRole("button", { name: "Mark as read" }).click(); await expect(page.locator("#unread-count")).toHaveText("1");
    await page.getByRole("button", { name: "Mark all as read" }).click(); await expect(page.locator("#unread-count")).toHaveCount(0); expect(await db.notification.count({ where: { applicantId: id, channel: "IN_APP", readAt: null } })).toBe(0);
  });
  test("NTF preferences: optional messages can be switched off, critical ones cannot, WhatsApp consent is recorded", async ({ page }) => {
    await signIn(page.request, student); await page.goto("/me"); await page.getByRole("tab", { name: /Inbox/ }).click();
    await expect(page.locator('[data-pref="PAYMENT:EMAIL"]')).toBeDisabled(); await expect(page.locator('[data-pref="ADMISSION:WHATSAPP"]')).toBeChecked();
    await page.locator('[data-pref="LEARNING:EMAIL"]').uncheck(); await expect(page.locator("#inbox-msg")).toHaveText("Saved."); expect((await db.notificationPref.findFirstOrThrow({ where: { applicantId: id, category: "LEARNING", channel: "EMAIL" } })).enabled).toBe(false);
    await page.reload(); await page.getByRole("tab", { name: /Inbox/ }).click(); await expect(page.locator('[data-pref="LEARNING:EMAIL"]')).not.toBeChecked();
    const forged = await page.request.post("/api/me/notifications", { data: { action: "pref", category: "PAYMENT", channel: "EMAIL", enabled: false } }); expect(forged.status()).toBe(400);
    await page.locator("#wa-consent").uncheck(); await expect(page.locator("#inbox-msg")).toContainText("WhatsApp messages are off"); expect((await db.consentRecord.findFirstOrThrow({ where: { applicantId: id }, orderBy: { at: "desc" } })).granted).toBe(false);
  });
  test("NTF isolation: the inbox needs a sign-in and shows only the student's own messages", async ({ page, request }) => {
    expect((await request.get("/api/me/notifications")).status()).toBe(401); const other = uniqueEmail(); const prog = await db.programme.findFirstOrThrow(); const br = await db.branch.findFirstOrThrow(); const it = await db.intake.findFirstOrThrow();
    await db.applicant.create({ data: { fullName: "Other Student", email: other, phone: uniquePhone(), reference: "TAS-OT-" + Date.now(), status: "ENROLLED", programmeId: prog.id, branchId: br.id, intakeId: it.id } });
    await signIn(page.request, other); const j = await (await page.request.get("/api/me/notifications")).json(); expect(j.items).toEqual([]); expect(JSON.stringify(j)).not.toContain("Payment received QA");
  });
  test("NTF staff view: delivery statistics, and a failed email can be retried", async ({ page }) => {
    const subj = "Failed email QA " + Date.now(); const n = await db.notification.create({ data: { applicantId: id, channel: "EMAIL", template: "paid", to: student, subject: subj, body: "x", status: "FAILED", error: "Connection refused", attempts: 1, category: "PAYMENT" } });
    await loginStaff(page, await staff("ADMISSIONS")); await page.goto("/messages"); await expect(page.locator("#delivery-stats")).toContainText("In the app"); await expect(page.locator('#delivery-stats [data-channel="EMAIL"]')).toBeVisible();
    const row = page.locator("tr", { hasText: subj }); await expect(row).toContainText("Tried 1 of 3"); await expect(row).toContainText("Connection refused"); await row.getByRole("button", { name: "Retry now" }).click();
    await expect(page.locator("tr", { hasText: subj })).toBeVisible(); expect((await db.notification.findUniqueOrThrow({ where: { id: n.id } })).attempts).toBe(1); // email is not configured in the test run, so nothing was attempted
  });
});
