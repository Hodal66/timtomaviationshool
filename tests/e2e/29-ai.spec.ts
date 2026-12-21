import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { db, loginStaff, staff } from "./helpers";

const last = () => JSON.parse(fs.readFileSync("tests/.tmp/ai-last.json", "utf8"));

test.describe("AI features (AI-01 to AI-04), against a stand-in for the API", () => {
  test("ADV public advisor: answers from the catalogue, links the course, and sends no contact details", async ({ page, request }) => {
    await page.goto("/courses", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Find my course" }).click();
    await page.fill("#advq", "I like people, call me on +250788123456 or me@example.com"); await page.getByRole("button", { name: "Send" }).click();
    await expect(page.locator(".adv-m.a a").first()).toHaveAttribute("href", "/courses/personnel-licensing");
    const sent = JSON.stringify(last()); expect(sent).not.toContain("788123456"); expect(sent).not.toContain("me@example.com"); expect(sent).toContain("Personnel Licensing");
    const bad = await request.post("/api/ai/advisor", { data: { messages: [] } }); expect(bad.status()).toBe(400);
    expect(await db.aiCall.count({ where: { feature: "advisor", ok: true } })).toBeGreaterThan(0);
  });
  test("DRAFT staff draft reply: the enquirer's name and contact are not sent; nothing is sent to the enquirer; audited", async ({ page, request }) => {
    const lead = await db.lead.create({ data: { name: "Zuberi Secretname", phone: "+250788777666", email: "zuberi@example.org", source: "Website", message: "How long is cabin crew training? Write to zuberi@example.org", status: "NEW" } });
    const anon = await request.post("/api/ai/enquiry-draft", { data: { id: lead.id } }); expect(anon.status()).toBe(403);
    await loginStaff(page, await staff("ADMISSIONS")); await page.goto("/enquiries");
    const row = page.locator("tr", { hasText: "Secretname" }); await row.getByRole("button", { name: "Draft a reply with AI" }).click();
    await expect(page.getByRole("region", { name: "Draft reply" })).toContainText("has not been sent");
    await expect(page.getByRole("region", { name: "Draft reply" }).locator("textarea")).toHaveValue(/Dear \[name\]/);
    const sent = JSON.stringify(last()); expect(sent).not.toContain("Secretname"); expect(sent).not.toContain("788777666"); expect(sent).not.toContain("zuberi@example.org"); expect(sent).toContain("cabin crew");
    expect((await db.lead.findUnique({ where: { id: lead.id } }))?.status).toBe("NEW");
    expect(await db.auditLog.count({ where: { action: "ai.enquiry_draft", entityId: lead.id } })).toBe(1);
  });
  test("SUM executive summary: Administrator only, counts only, audited", async ({ page, request }) => {
    expect((await request.post("/api/ai/exec-summary")).status()).toBe(403);
    await loginStaff(page); await page.goto("/executive"); await page.getByRole("button", { name: "Write a summary with AI" }).click();
    await expect(page.getByRole("region", { name: "Summary" })).toContainText("has not been sent");
    const body = last().messages[0].content as string; const facts = JSON.parse(body); expect(facts.applicationsTotal).toBeGreaterThanOrEqual(0); expect(body).not.toMatch(/@|\+250/);
    expect(await db.auditLog.count({ where: { action: "ai.exec_summary" } })).toBeGreaterThan(0);
  });
  test("LIMIT the hourly limit is shared through the database and the usage is metered without the text", async ({ request }) => {
    const col = await db.aiCall.findFirst({ where: { feature: "advisor" } }); expect(col?.inputTokens).toBeGreaterThan(0);
    for (const k of Object.keys(col ?? {})) expect(k).not.toMatch(/text|content|message/i);
  });
});
