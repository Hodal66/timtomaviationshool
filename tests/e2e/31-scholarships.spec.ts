import { test, expect } from "@playwright/test";
import { db, loginStaff, staff, uniquePhone, uniqueEmail } from "./helpers";

test.describe("Scholarships and discounts (ADM-09)", () => {
  test("ADM-09 Admissions asks, Finance approves, the tuition invoice drops, the student sees it; admissions cannot approve", async ({ browser }) => {
    const prog = await db.programme.findFirstOrThrow({ where: { slug: "personnel-licensing" } }); const br = await db.branch.findFirstOrThrow(); const intake = await db.intake.findFirstOrThrow(); const ref = "TAS-SCH-" + Date.now().toString(36).toUpperCase();
    const a = await db.applicant.create({ data: { fullName: "Scholar Student", email: uniqueEmail(), phone: uniquePhone(), reference: ref, status: "ADMITTED", programmeId: prog.id, branchId: br.id, intakeId: intake.id } as never });
    await db.invoice.create({ data: { reference: `TUI-${ref}-1`, applicantId: a.id, kind: "TUITION", installment: 1, amountMinor: 200000, currency: "RWF", description: "Tuition" } });
    const actx = await browser.newContext(); const ap = await actx.newPage(); await loginStaff(ap, await staff("ADMIN"));
    await ap.goto("/scholarships"); await ap.locator("input[name=ref]").fill(ref); await ap.locator("select[name=mode]").selectOption("PERCENT"); await ap.locator("input[name=value]").fill("25"); await ap.locator("textarea[name=reason]").fill("Merit award from the entrance test");
    await ap.getByRole("button", { name: "Send for approval" }).click(); await expect(ap.getByRole("status")).toContainText("Request sent");
    const mctx = await browser.newContext(); const mp = await mctx.newPage(); await loginStaff(mp, await staff("ADMISSIONS")); await mp.goto("/scholarships"); await expect(mp.getByRole("button", { name: "Approve" })).toHaveCount(0);
    const fctx = await browser.newContext(); const fp = await fctx.newPage(); await loginStaff(fp, await staff("FINANCE")); await fp.goto("/scholarships");
    const li = fp.locator("li", { hasText: ref }); await expect(li).toContainText("25%"); await li.getByRole("button", { name: "Approve" }).click(); await expect(fp.getByRole("status")).toContainText("Decision saved");
    await expect.poll(async () => (await db.invoice.findFirstOrThrow({ where: { applicantId: a.id } })).amountMinor).toBe(200000 - Math.floor(((prog.feeRwf ?? 0) * 25) / 100));
    await expect(fp.locator("tbody tr", { hasText: ref })).toContainText("Approved");
    await fp.goto("/payments"); await fp.locator(".dt-search input").first().fill(`TUI-${ref}-1`); await expect(fp.locator("tbody tr", { hasText: `TUI-${ref}-1` }).first()).toContainText((200000 - Math.floor(((prog.feeRwf ?? 0) * 25) / 100)).toLocaleString("en-US"));
  });
});
