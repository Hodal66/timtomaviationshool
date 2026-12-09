import { test, expect } from "@playwright/test";
import bcrypt from "bcryptjs";
import { db, loginStaff, staff, PASS } from "./helpers";

test.skip(process.env.OPEN_TEST_MODE === "1", "sign-in is off in open test mode");
test.describe.serial("Branch-based access (SYS-01)", () => {
  const ts = Date.now(), email = `bm.kgl.${ts}@test.local`, kglName = `Scope Kigali ${ts}`, nyaName = `Scope Nyamata ${ts}`; let nyaId = "", kglId = "", uploadId = "", bmId = "";
  test.beforeAll(async () => {
    const kgl = await db.branch.findFirstOrThrow({ where: { code: "KGL" } }), nya = await db.branch.findFirstOrThrow({ where: { code: "NYA" } }); const prog = await db.programme.findFirstOrThrow({ where: { slug: "personnel-licensing" } }); const intake = await db.intake.findFirstOrThrow();
    const mk = async (name: string, branchId: string, n: number) => db.applicant.create({ data: { fullName: name, email: `scope.${n}.${ts}@example.com`, phone: `+25078${String(ts).slice(-6)}${n}`, reference: `TAS-SC${n}-${ts}`.slice(0, 22), status: "SUBMITTED", programmeId: prog.id, branchId, intakeId: intake.id } });
    kglId = (await mk(kglName, kgl.id, 1)).id; nyaId = (await mk(nyaName, nya.id, 2)).id;
    uploadId = (await db.upload.create({ data: { kind: "National ID or passport", filename: "id.pdf", mime: "application/pdf", size: 5, data: Buffer.from("%PDF-"), applicantId: nyaId } })).id;
    bmId = (await db.user.create({ data: { email, name: "Brenda QA Branch Manager", role: "BRANCH_MANAGER", branchId: kgl.id, passwordHash: await bcrypt.hash(PASS, 4) } })).id;
  });
  test("BRN-01 A branch manager sees only their own branch's applicants; another branch's record and documents are not found", async ({ page }) => {
    await loginStaff(page, { email, password: PASS }); await page.goto("/admissions"); await page.locator(".dt-search input").fill(`Scope `); await expect(page.locator("tbody")).toContainText(kglName); await expect(page.locator("tbody")).not.toContainText(nyaName);
    expect((await page.request.get(`/admissions/${kglId}`)).status()).toBe(200); expect((await page.request.get(`/admissions/${nyaId}`)).status()).toBe(404); expect((await page.request.get(`/api/documents/${uploadId}`)).status()).toBe(404);
    const csv = await (await page.request.get("/api/export")).text(); expect(csv).toContain(kglName.replace(/"/g, "")); expect(csv).not.toContain(nyaName);
  });
  test("BRN-02 Actions on another branch's applicant are refused even when the real form is submitted with a forged id", async ({ page }) => {
    await loginStaff(page, { email, password: PASS }); await page.goto(`/admissions/${kglId}`);
    const post = (id: string, note: string) => page.evaluate(async ({ id, note }) => { const form = [...document.querySelectorAll("form")].find((f) => f.querySelector("[name=note]") && f.querySelector("input[name=id]") && !f.querySelector("[name=docId]")) as HTMLFormElement; const fd = new FormData(form); fd.set("id", id); fd.set("note", note); return (await fetch(location.href, { method: "POST", body: fd })).status; }, { id, note });
    await post(kglId, "own branch note"); expect(await db.applicationEvent.count({ where: { applicantId: kglId, message: "own branch note" } })).toBe(1); // control: the same request works for the manager's own branch
    await post(nyaId, "forged note"); expect(await db.applicationEvent.count({ where: { applicantId: nyaId, message: "forged note" } })).toBe(0);
  });
  test("BRN-03 Administrators and the Head of Academics still see every branch; the permission matrix and branch assignment work", async ({ page, browser }) => {
    await loginStaff(page, await staff("ADMIN")); await page.goto("/admissions"); await page.locator(".dt-search input").fill("Scope "); await expect(page.locator("tbody")).toContainText(kglName); await expect(page.locator("tbody")).toContainText(nyaName);
    await page.goto("/permissions"); await expect(page.locator("#perm-matrix")).toContainText("Read applicant records and invoices"); await expect(page.locator("#branch-bound")).toContainText("Brenda QA Branch Manager"); await expect(page.locator("#branch-bound")).toContainText("Kigali");
    await page.goto("/admin/users"); await page.locator(".dt-search input").fill("Brenda"); await page.locator("tbody tr", { hasText: "Brenda" }).locator("summary").click(); const f = page.locator("tbody tr", { hasText: "Brenda" }).locator("form", { has: page.locator("select[name=branchId]") });
    await f.locator("select[name=branchId]").selectOption({ label: "Bugesera–Nyamata" }); await f.getByRole("button", { name: "Set branch" }).click(); await expect.poll(async () => (await db.user.findUniqueOrThrow({ where: { id: bmId }, include: { branch: true } })).branch?.code).toBe("NYA");
    const ctx = await browser.newContext(); const p2 = await ctx.newPage(); await loginStaff(p2, { email, password: PASS }); expect((await p2.request.get(`/admissions/${nyaId}`)).status()).toBe(200); expect((await p2.request.get(`/admissions/${kglId}`)).status()).toBe(404); await ctx.close();
    expect(await db.auditLog.count({ where: { entityId: bmId, action: "user.branch" } })).toBe(1);
    const a = await browser.newContext(); const ap = await a.newPage(); await loginStaff(ap, await staff("ACADEMIC")); expect((await ap.request.get("/permissions")).url()).toContain("/dashboard"); await a.close();
  });
});
