import { describe, it, expect, afterEach } from "vitest";
import { db, uniquePhone } from "./db";
import { notifyApplicant, COPY, setConsent, hasConsent, retryOne, retryFailedEmails, deliveryStats, MAX_ATTEMPTS } from "@/lib/notify";
import { escalateRepeatedAbsence } from "@/lib/online";
import { createLecturer, type Actor } from "@/lib/lecturers";
import { ensureGroup } from "@/lib/teaching";

let n = 0; const u = () => `${Date.now().toString(36)}${n++}`;
const acad: Actor = { uid: "acad-" + u(), name: "Academic Head", role: "ACADEMIC" };
async function student() {
  const prog = await db.programme.create({ data: { code: "NTF" + u(), name: "Notify " + u(), type: "CERTIFICATE", status: "DRAFT", modules: [] } }); const br = await db.branch.findFirstOrThrow(); const it = await db.intake.findFirstOrThrow({ orderBy: { startsOn: "asc" } });
  const a = await db.applicant.create({ data: { fullName: "Notify Student", email: `ns${u()}@example.com`, phone: uniquePhone(), reference: "TAS-N-" + u().toUpperCase(), status: "ENROLLED", programmeId: prog.id, branchId: br.id, intakeId: it.id } }); return { a, prog, br, it };
}
const rows = (id: string) => db.notification.findMany({ where: { applicantId: id }, orderBy: { createdAt: "asc" } });
const keep = { ...process.env };
afterEach(() => { process.env.SMTP_PASS = keep.SMTP_PASS; process.env.SMTP_HOST = keep.SMTP_HOST; process.env.SMTP_PORT = keep.SMTP_PORT; if (keep.SMTP_PASS === undefined) delete process.env.SMTP_PASS; if (keep.SMTP_HOST === undefined) delete process.env.SMTP_HOST; if (keep.SMTP_PORT === undefined) delete process.env.SMTP_PORT; });

describe("notification engine (NTF)", () => {
  it("one event creates an in-app message, an email record and a queued WhatsApp, each in its category", async () => {
    const { a } = await student(); await notifyApplicant(a.id, (x) => COPY.paid(x, "INV-1")); const r = await rows(a.id);
    expect(r.map((x) => x.channel).sort()).toEqual(["EMAIL", "IN_APP", "WHATSAPP"]); expect(new Set(r.map((x) => x.category))).toEqual(new Set(["PAYMENT"]));
    expect(r.find((x) => x.channel === "IN_APP")!.status).toBe("SENT"); expect(r.find((x) => x.channel === "WHATSAPP")!.status).toBe("QUEUED");
  });
  it("the same event with the same key is never sent twice (NTF-04)", async () => {
    const { a } = await student(); const go = () => notifyApplicant(a.id, (x) => COPY.paid(x, "INV-2"), { dedupeKey: "due:inv2:2026-12-01" });
    await go(); await go(); await go(); expect((await rows(a.id)).length).toBe(3); await notifyApplicant(a.id, (x) => COPY.paid(x, "INV-2"), { dedupeKey: "due:inv2:2026-12-02" }); expect((await rows(a.id)).length).toBe(6);
  });
  it("optional categories can be switched off per channel; critical ones cannot (NTF-11)", async () => {
    const { a } = await student(); await db.notificationPref.createMany({ data: [{ applicantId: a.id, category: "LEARNING", channel: "WHATSAPP", enabled: false }, { applicantId: a.id, category: "LEARNING", channel: "IN_APP", enabled: false }, { applicantId: a.id, category: "PAYMENT", channel: "WHATSAPP", enabled: false }] });
    await notifyApplicant(a.id, (x) => ({ template: "result_published", subject: "Result", text: "Your result is out " + x.reference }));
    let r = await rows(a.id); expect(r.map((x) => x.channel).sort()).toEqual(["EMAIL", "WHATSAPP"]); expect(r.find((x) => x.channel === "WHATSAPP")!.status).toBe("SKIPPED"); expect(r.find((x) => x.channel === "WHATSAPP")!.error).toMatch(/Turned off/);
    await notifyApplicant(a.id, (x) => COPY.invoice(x, "INV-3", "Fee", 1000)); r = (await rows(a.id)).filter((x) => x.category === "PAYMENT"); expect(r.find((x) => x.channel === "WHATSAPP")!.status).toBe("QUEUED");
  });
  it("WhatsApp needs consent and the latest choice wins (NTF-12)", async () => {
    const { a } = await student(); expect(await hasConsent(a.id, "WHATSAPP")).toBe(true); await setConsent(a.id, "WHATSAPP", false, "Student portal"); expect(await hasConsent(a.id, "WHATSAPP")).toBe(false);
    await notifyApplicant(a.id, (x) => COPY.paid(x, "INV-4")); expect((await rows(a.id)).find((x) => x.channel === "WHATSAPP")).toMatchObject({ status: "SKIPPED", error: "Consent withdrawn" });
    await setConsent(a.id, "WHATSAPP", true, "Student portal"); expect(await hasConsent(a.id, "WHATSAPP")).toBe(true); expect(await db.consentRecord.count({ where: { applicantId: a.id } })).toBe(2);
  });
  it("failed email is recorded, retried with a limit, and can be retried by staff (NTF-08)", async () => {
    process.env.SMTP_PASS = "x"; process.env.SMTP_HOST = "127.0.0.1"; process.env.SMTP_PORT = "1";
    const { a } = await student(); await notifyApplicant(a.id, (x) => COPY.paid(x, "INV-5")); let em = (await rows(a.id)).find((x) => x.channel === "EMAIL")!;
    expect(em.status).toBe("FAILED"); expect(em.attempts).toBe(1); expect(em.error).toBeTruthy();
    expect(await retryFailedEmails()).toMatchObject({ tried: expect.any(Number) }); em = (await db.notification.findUnique({ where: { id: em.id } }))!; expect(em.attempts).toBe(1); // too soon: 15 minutes have not passed
    expect(await retryOne(em.id)).toMatch(/failed again/); expect((await db.notification.findUnique({ where: { id: em.id } }))!.attempts).toBe(2);
    await db.notification.update({ where: { id: em.id }, data: { lastTriedAt: new Date(Date.now() - 3600e3) } }); const out = await retryFailedEmails(); expect(out.tried).toBeGreaterThanOrEqual(1);
    em = (await db.notification.findUnique({ where: { id: em.id } }))!; expect(em.attempts).toBe(MAX_ATTEMPTS); await db.notification.update({ where: { id: em.id }, data: { lastTriedAt: new Date(Date.now() - 86400e3) } }); await retryFailedEmails(); expect((await db.notification.findUnique({ where: { id: em.id } }))!.attempts).toBe(MAX_ATTEMPTS);
    expect(await retryOne("missing")).toMatch(/not waiting/);
  });
  it("without email set up nothing is sent and nothing is retried", async () => {
    delete process.env.SMTP_PASS; const { a } = await student(); await notifyApplicant(a.id, (x) => COPY.paid(x, "INV-6")); expect((await rows(a.id)).find((x) => x.channel === "EMAIL")).toMatchObject({ status: "SKIPPED" }); expect(await retryFailedEmails()).toEqual({ tried: 0, sent: 0 });
  });
  it("delivery statistics count by channel and result (NTF-08)", async () => {
    const { a } = await student(); await notifyApplicant(a.id, (x) => COPY.paid(x, "INV-7")); await db.notification.updateMany({ where: { applicantId: a.id, channel: "IN_APP" }, data: { readAt: new Date() } });
    const s = await deliveryStats(7); expect(s.IN_APP.total).toBeGreaterThanOrEqual(1); expect(s.IN_APP.read).toBeGreaterThanOrEqual(1); expect(s.WHATSAPP.queued).toBeGreaterThanOrEqual(1);
  });
  it("two online classes missed in a row alert staff once a week (NTF-07)", async () => {
    const { a, prog, br, it } = await student(); const r = await createLecturer(acad, { name: "Esc Lect " + u(), email: `el.${u()}@test.local`, password: "a-long-password" } as never); if (typeof r === "string") throw new Error(r);
    const g = await ensureGroup({ programmeId: prog.id, branchId: br.id, intakeId: it.id, session: "WEEKDAY" }); const room = await db.room.create({ data: { name: "E" + u(), branchId: br.id } });
    const slot = await db.timetableSlot.create({ data: { groupId: g.id, roomId: room.id, lecturerId: r.id, dayOfWeek: 1, startMin: 480, endMin: 600, subject: "Meteorology", mode: "ONLINE" } }); await db.applicant.update({ where: { id: a.id }, data: { classGroupId: g.id } });
    const mk = async (d: string, status: "ABSENT" | "PRESENT") => { const s = await db.classSession.create({ data: { slotId: slot.id, date: new Date(d) } }); await db.attendance.create({ data: { sessionId: s.id, applicantId: a.id, status } }); return s; };
    await mk("2026-10-05", "ABSENT"); expect(await escalateRepeatedAbsence(g.id, a.id, new Date("2026-10-05"), "Meteorology")).toBe(false);
    await mk("2026-10-12", "ABSENT"); expect(await escalateRepeatedAbsence(g.id, a.id, new Date("2026-10-12"), "Meteorology")).toBe(true); expect(await escalateRepeatedAbsence(g.id, a.id, new Date("2026-10-12"), "Meteorology")).toBe(false);
    expect(await db.applicationEvent.count({ where: { applicantId: a.id, message: { contains: "Missed 2 online classes" } } })).toBe(1);
    await mk("2026-10-19", "PRESENT"); expect(await escalateRepeatedAbsence(g.id, a.id, new Date("2026-10-19"), "Meteorology")).toBe(false);
  });
});
