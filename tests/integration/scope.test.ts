import { describe, it, expect } from "vitest";
import { db, uniquePhone } from "./db";
import { branchScope, bw, viaApplicant, viaHolder, mayUseApplicant, BRANCH_BOUND } from "@/lib/scope";

let n = 0; const u = () => `${Date.now().toString(36)}${n++}`;
describe("branch scope (SYS-01)", () => {
  it("only branch managers and admissions staff with a branch are limited; others see everything", async () => {
    const kgl = await db.branch.findFirstOrThrow({ where: { code: "KGL" } }); const mk = (role: string, branchId: string | null) => db.user.create({ data: { email: `sc.${u()}@test.local`, name: "Sc " + role, role: role as never, passwordHash: "x", branchId } });
    const bm = await mk("BRANCH_MANAGER", kgl.id), ad = await mk("ADMISSIONS", kgl.id), bmNone = await mk("BRANCH_MANAGER", null), adm = await mk("ADMIN", kgl.id), fin = await mk("FINANCE", kgl.id), lec = await mk("LECTURER", kgl.id);
    expect(BRANCH_BOUND).toEqual(["BRANCH_MANAGER", "ADMISSIONS"]); expect(await branchScope({ uid: bm.id, role: "BRANCH_MANAGER" })).toBe(kgl.id); expect(await branchScope({ uid: ad.id, role: "ADMISSIONS" })).toBe(kgl.id);
    expect(await branchScope({ uid: bmNone.id, role: "BRANCH_MANAGER" })).toBeNull(); for (const x of [adm, fin, lec]) expect(await branchScope({ uid: x.id, role: x.role }), x.role).toBeNull(); expect(await branchScope(null)).toBeNull();
    expect([bw(kgl.id), bw(null), viaApplicant(kgl.id), viaApplicant(null), viaHolder(kgl.id)]).toEqual([{ branchId: kgl.id }, {}, { applicant: { branchId: kgl.id } }, {}, { holder: { branchId: kgl.id } }]);
  });
  it("an applicant of another branch is off limits; a record id that does not exist is too", async () => {
    const [kgl, nya] = await Promise.all([db.branch.findFirstOrThrow({ where: { code: "KGL" } }), db.branch.findFirstOrThrow({ where: { code: "NYA" } })]); const prog = await db.programme.create({ data: { code: "SC" + u(), name: "Scope " + u(), type: "CERTIFICATE", status: "DRAFT" } }); const it = await db.intake.findFirstOrThrow();
    const a = await db.applicant.create({ data: { fullName: "Scope A", email: `a.${u()}@example.com`, phone: uniquePhone(), reference: "TAS-SA-" + u().toUpperCase(), status: "SUBMITTED", programmeId: prog.id, branchId: nya.id, intakeId: it.id } });
    const bm = await db.user.create({ data: { email: `sc2.${u()}@test.local`, name: "Sc BM", role: "BRANCH_MANAGER", passwordHash: "x", branchId: kgl.id } }); const s = { uid: bm.id, role: "BRANCH_MANAGER" };
    expect(await mayUseApplicant(s, a.id)).toBe(false); expect(await mayUseApplicant(s, "nope")).toBe(false); await db.user.update({ where: { id: bm.id }, data: { branchId: nya.id } }); expect(await mayUseApplicant(s, a.id)).toBe(true); expect(await mayUseApplicant({ uid: "x", role: "ADMIN" }, a.id)).toBe(true);
  });
});
