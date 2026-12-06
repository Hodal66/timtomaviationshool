import { describe, it, expect } from "vitest";
import { db, uniquePhone } from "./db";
import { cleanDemoData, type Markers } from "@/lib/demo-cleanup";

let n = 0; const u = () => `${Date.now().toString(36)}${n++}`;
/** Own markers, so the demo records other tests rely on are never touched. */
async function fixture() {
  const id = u(); const mk: Markers = { applicantNames: [`Demo Cleanup A ${id}`, `Demo Cleanup B ${id}`], paymentRefs: [`DC-${id}-1`], certificateNumbers: [`DC-CERT-${id}`], lecturerEmails: [`dc.${id}@lecturers.tas.invalid`], roomNames: [`DC Room ${id}`], groupName: `DC Group ${id}`, unmatched: null };
  const prog = await db.programme.create({ data: { code: "DC" + id, name: "DC Prog " + id, type: "CERTIFICATE", status: "DRAFT" } }); const br = await db.branch.findFirstOrThrow({ where: { code: "KGL" } }); const it = await db.intake.findFirstOrThrow();
  const lec = await db.user.create({ data: { email: mk.lecturerEmails[0], name: "DC Lecturer", role: "LECTURER", passwordHash: "x" } }); const room = await db.room.create({ data: { name: mk.roomNames[0], branchId: br.id } });
  const grp = await db.classGroup.create({ data: { name: mk.groupName, programmeId: prog.id, branchId: br.id, intakeId: it.id, session: "WEEKDAY" } });
  const mkA = (name: string) => db.applicant.create({ data: { fullName: name, status: "ENROLLED", programmeId: prog.id, branchId: br.id, intakeId: it.id, classGroupId: grp.id } });
  const [a, b] = [await mkA(mk.applicantNames[0]), await mkA(mk.applicantNames[1])];
  await db.payment.create({ data: { reference: mk.paymentRefs[0], amountMinor: 1000, channel: "MTN_MOMO", status: "RECONCILED", applicantId: a.id } }); await db.certificate.create({ data: { number: mk.certificateNumbers[0], holderId: a.id, programmeId: prog.id, issuedOn: new Date("2028-01-01") } });
  const slot = await db.timetableSlot.create({ data: { groupId: grp.id, roomId: room.id, lecturerId: lec.id, dayOfWeek: 1, startMin: 480, endMin: 600, subject: "DC subject" } });
  return { mk, prog, br, lec, room, grp, a, b, slot };
}
describe("demo data clean-up", () => {
  it("a dry run reports what would go and changes nothing", async () => {
    const f = await fixture(); const r = await cleanDemoData(db, { markers: f.mk }); expect(r).toMatchObject({ applicants: 2, payments: 1, certificates: 1, slots: 1, groups: 1, rooms: 1, lecturers: 1, refused: null, applied: false });
    expect(await db.applicant.count({ where: { fullName: { in: f.mk.applicantNames } } })).toBe(2); expect(await db.user.count({ where: { email: f.mk.lecturerEmails[0] } })).toBe(1);
  });
  it("applying removes the demo records and leaves programmes, branches, intakes and real applicants alone", async () => {
    const f = await fixture(); const real = await db.applicant.create({ data: { fullName: "Real Person " + u(), email: `real.${u()}@example.com`, phone: uniquePhone(), reference: "TAS-R-" + u().toUpperCase(), status: "SUBMITTED", programmeId: f.prog.id, branchId: f.br.id, intakeId: (await db.intake.findFirstOrThrow()).id } });
    const r = await cleanDemoData(db, { apply: true, markers: f.mk }); expect(r).toMatchObject({ applicants: 2, payments: 1, certificates: 1, slots: 1, groups: 1, rooms: 1, lecturers: 1, applied: true });
    expect(await db.applicant.count({ where: { fullName: { in: f.mk.applicantNames } } })).toBe(0); expect([await db.payment.count({ where: { reference: f.mk.paymentRefs[0] } }), await db.classGroup.count({ where: { name: f.mk.groupName } }), await db.room.count({ where: { name: f.mk.roomNames[0] } }), await db.user.count({ where: { email: f.mk.lecturerEmails[0] } })]).toEqual([0, 0, 0, 0]);
    expect(await db.applicant.count({ where: { id: real.id } })).toBe(1); expect(await db.programme.count({ where: { id: f.prog.id } })).toBe(1); expect(await db.branch.count()).toBeGreaterThanOrEqual(3);
    expect(await cleanDemoData(db, { apply: true, markers: f.mk })).toMatchObject({ applicants: 0, payments: 0, slots: 0, refused: null });
  });
  it("refuses, changing nothing, when someone has worked on a demo applicant", async () => {
    const f = await fixture(); await db.ticket.create({ data: { applicantId: f.a.id, subject: "Question", status: "OPEN" } } as never);
    const r = await cleanDemoData(db, { apply: true, markers: f.mk }); expect(r.refused).toMatch(/someone has worked on demo records/); expect(r.applied).toBe(false); expect(await db.applicant.count({ where: { fullName: { in: f.mk.applicantNames } } })).toBe(2);
  });
  it("keeps the demo group, rooms and lecturers when real students or classes depend on them", async () => {
    const f = await fixture(); await db.applicant.create({ data: { fullName: "Real In Group " + u(), email: `rg.${u()}@example.com`, phone: uniquePhone(), reference: "TAS-G-" + u().toUpperCase(), status: "ENROLLED", programmeId: f.prog.id, branchId: f.br.id, intakeId: (await db.intake.findFirstOrThrow()).id, classGroupId: f.grp.id } });
    const r = await cleanDemoData(db, { apply: true, markers: f.mk }); expect(r.groups).toBe(0); expect(r.kept.join(" ")).toMatch(/non-demo students attached/); expect(await db.classGroup.count({ where: { name: f.mk.groupName } })).toBe(1); expect(await db.timetableSlot.count({ where: { id: f.slot.id } })).toBe(1);
    expect(r.applicants).toBe(2); expect(await db.applicant.count({ where: { fullName: { in: f.mk.applicantNames } } })).toBe(0);
  });
  it("removes the unclaimed demo payment made with the demo applicants, but not an older or different one", async () => {
    const f = await fixture(); const mk = { ...f.mk, unmatched: { amountMinor: 75123, channel: "AIRTEL_MONEY" as const } };
    const mine = await db.payment.create({ data: { amountMinor: 75123, channel: "AIRTEL_MONEY", status: "UNMATCHED" } }); const older = await db.payment.create({ data: { amountMinor: 75123, channel: "AIRTEL_MONEY", status: "UNMATCHED", paidAt: new Date(Date.now() - 3600e3) } }); const other = await db.payment.create({ data: { amountMinor: 75124, channel: "AIRTEL_MONEY", status: "UNMATCHED" } });
    const r = await cleanDemoData(db, { apply: true, markers: mk }); expect(r.payments).toBe(2); expect(await db.payment.count({ where: { id: mine.id } })).toBe(0); expect(await db.payment.count({ where: { id: { in: [older.id, other.id] } } })).toBe(2);
  });
  it("never matches real applications: a person with the same name but a reference or email stays", async () => {
    const f = await fixture(); const same = await db.applicant.create({ data: { fullName: f.mk.applicantNames[0], email: `same.${u()}@example.com`, phone: uniquePhone(), reference: "TAS-S-" + u().toUpperCase(), status: "SUBMITTED", programmeId: f.prog.id, branchId: f.br.id, intakeId: (await db.intake.findFirstOrThrow()).id } });
    await cleanDemoData(db, { apply: true, markers: f.mk }); expect(await db.applicant.count({ where: { id: same.id } })).toBe(1);
  });
});
