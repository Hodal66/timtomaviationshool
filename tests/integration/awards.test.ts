import { describe, it, expect } from "vitest";
import { db, uniquePhone } from "./db";
import { setTuitionPlan, recordPayment } from "@/lib/finance";
import { requestAward, decideAward, worthOf } from "@/lib/awards";

let n = 0; const tag = () => Date.now().toString(36).toUpperCase() + n++;
async function admitted(fee = 300000, plan = 3) {
  const prog = await db.programme.create({ data: { code: "AW" + tag(), name: "Award Test " + n, type: "CERTIFICATE", status: "DRAFT", feeRwf: fee } }); const br = await db.branch.findFirstOrThrow(); const intake = await db.intake.findFirstOrThrow();
  const a = await db.applicant.create({ data: { fullName: "Award Tester", email: `aw${tag()}@example.com`, phone: uniquePhone(), reference: "TAS-AW-" + tag(), status: "ADMITTED", programmeId: prog.id, branchId: br.id, intakeId: intake.id } as never });
  await setTuitionPlan(a.id, plan, "QA"); return a;
}
const invs = (id: string) => db.invoice.findMany({ where: { applicantId: id, kind: "TUITION" }, orderBy: { installment: "asc" }, include: { payments: true } });
const fin = { uid: "u-fin", name: "Finance A", role: "FINANCE" }, adm = { uid: "u-adm", name: "Admissions A", role: "ADMISSIONS" };
const ask = (ref: string, over: object = {}) => requestAward({ applicantRef: ref, type: "SCHOLARSHIP", mode: "PERCENT", value: 50, reason: "Top of the entrance test", ...over }, adm);

describe("scholarships and discounts (ADM-09)", () => {
  it("worth is a share of the fee or a fixed sum, never more than is still unpaid", () => {
    expect(worthOf({ mode: "PERCENT", value: 25 }, 100000, 100000)).toBe(25000); expect(worthOf({ mode: "FIXED", value: 90000 }, 100000, 40000)).toBe(40000); expect(worthOf({ mode: "FIXED", value: 5 }, 0, 0)).toBe(0);
  });
  it("refuses bad requests: unknown student, no tuition yet, weak input, a second open request", async () => {
    const a = await admitted();
    expect(await ask("NOPE")).toMatch(/No applicant/); expect(await ask(a.reference!, { value: 0 })).toMatch(/above zero/); expect(await ask(a.reference!, { value: 150 })).toMatch(/above 100/);
    expect(await ask(a.reference!, { reason: "x" })).toMatch(/reason/); expect(await ask(a.reference!, { type: "SPONSORSHIP" })).toMatch(/sponsor/); expect(await ask(a.reference!, { type: "BONUS" })).toMatch(/Choose/);
    const b = await admitted(); await db.invoice.deleteMany({ where: { applicantId: b.id } }); expect(await ask(b.reference!)).toMatch(/tuition invoice/);
    expect(await ask(a.reference!)).toBeNull(); expect(await ask(a.reference!)).toMatch(/already a request/);
  });
  it("the requester cannot decide; approval lowers the last installments first and logs it; plan is then locked", async () => {
    const a = await admitted(300000, 3); expect(await ask(a.reference!, { value: 50 })).toBeNull(); const r = await db.award.findFirstOrThrow({ where: { applicantId: a.id } });
    expect(await decideAward(r.id, true, "", adm)).toMatch(/Someone else/);
    expect(await decideAward(r.id, true, "", fin)).toBeNull();
    const i = await invs(a.id); expect(i.map((x) => x.amountMinor)).toEqual([100000, 50000, 0]);
    expect(i[2].status).toBe("PAID"); expect(i[0].status).toBe("PENDING");
    const done = await db.award.findUniqueOrThrow({ where: { id: r.id } }); expect([done.status, done.appliedRwf, done.decidedBy]).toEqual(["APPROVED", 150000, "Finance A"]);
    expect(await db.auditLog.count({ where: { action: "award.approve", entityId: r.id } })).toBe(1);
    expect(await decideAward(r.id, true, "", fin)).toMatch(/already been decided/); expect(await setTuitionPlan(a.id, 1, "QA")).toMatch(/already applied/);
  });
  it("money already paid is never reduced, and a refusal needs a reason and changes nothing", async () => {
    const a = await admitted(300000, 1); const [first] = await invs(a.id); await recordPayment({ invoiceId: first.id, reference: "TXAW" + tag(), channel: "CASH", amountMinor: 100000, actor: "Fin" });
    expect(await ask(a.reference!, { mode: "FIXED", value: 250000, type: "DISCOUNT" })).toBeNull(); const r = await db.award.findFirstOrThrow({ where: { applicantId: a.id } });
    expect(await decideAward(r.id, false, "", fin)).toMatch(/why/); expect(await decideAward(r.id, false, "Not eligible", fin)).toBeNull(); expect((await invs(a.id))[0].amountMinor).toBe(300000);
    expect((await db.award.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("REJECTED");
    expect(await ask(a.reference!, { mode: "FIXED", value: 250000, type: "DISCOUNT" })).toBeNull(); const r2 = await db.award.findFirstOrThrow({ where: { applicantId: a.id, status: "REQUESTED" } });
    expect(await decideAward(r2.id, true, "ok", fin)).toBeNull(); const [x] = await invs(a.id); expect(x.amountMinor).toBe(100000); expect(x.status).toBe("PAID");
  });
});
