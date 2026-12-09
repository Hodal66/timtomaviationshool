import { describe, it, expect } from "vitest";
import { db, uniquePhone } from "./db";
import { saveDraft, publish, resetTemplate, livetext, letterText, letterVars } from "@/lib/templates";
import { notifyApplicant, COPY } from "@/lib/notify";
import { buildAdmissionLetter } from "@/lib/letter";

let n = 0; const u = () => `${Date.now().toString(36)}${n++}`;
async function student() {
  const prog = await db.programme.create({ data: { code: "TPL" + u(), name: "Tpl Programme " + u(), type: "CERTIFICATE", status: "DRAFT", modules: [] } }); const br = await db.branch.findFirstOrThrow(); const it = await db.intake.findFirstOrThrow({ orderBy: { startsOn: "asc" } });
  return db.applicant.create({ data: { fullName: "Tpl Student", email: `ts${u()}@example.com`, phone: uniquePhone(), reference: "TAS-T-" + u().toUpperCase(), status: "ENROLLED", programmeId: prog.id, branchId: br.id, intakeId: it.id }, include: { programme: true } });
}
const inApp = (id: string) => db.notification.findFirstOrThrow({ where: { applicantId: id, channel: "IN_APP" }, orderBy: { createdAt: "desc" } });
describe("editable templates (SYS-04)", () => {
  it("a draft is not used until it is published; publishing changes what students receive; reset restores the built-in text", async () => {
    await resetTemplate("MESSAGE", "paid"); const a = await student();
    expect(await saveDraft("MESSAGE", "paid", "Thanks {{name}}: {{invoiceRef}} paid", "Dear {{name}}, your payment {{invoiceRef}} for {{programme}} is confirmed.{{signature}}", "Tester")).toBeNull(); expect(await livetext("MESSAGE", "paid")).toBeNull();
    await notifyApplicant(a.id, (x) => COPY.paid(x, "INV-A")); expect((await inApp(a.id)).subject).toBe("Payment received (INV-A)");
    expect(await publish("MESSAGE", "paid", "Tester")).toBeNull(); const b = await student(); await notifyApplicant(b.id, (x) => COPY.paid(x, "INV-B")); const m = await inApp(b.id);
    expect(m.subject).toBe("Thanks Tpl: INV-B paid"); expect(m.body).toContain(`Dear Tpl, your payment INV-B for ${b.programme.name} is confirmed.`); expect(m.body).toContain("Timtom Aviation School");
    const row = await db.template.findUniqueOrThrow({ where: { kind_key: { kind: "MESSAGE", key: "paid" } } }); expect([row.version, row.publishedBy]).toEqual([1, "Tester"]);
    await saveDraft("MESSAGE", "paid", "Draft only {{name}}", "A later draft that must not go out yet, {{name}}.", "Tester"); const c = await student(); await notifyApplicant(c.id, (x) => COPY.paid(x, "INV-C")); expect((await inApp(c.id)).subject).toBe("Thanks Tpl: INV-C paid");
    expect(await resetTemplate("MESSAGE", "paid")).toBeNull(); const d = await student(); await notifyApplicant(d.id, (x) => COPY.paid(x, "INV-D")); expect((await inApp(d.id)).subject).toBe("Payment received (INV-D)");
  });
  it("refuses bad drafts: unknown placeholders, empty subject, unknown template", async () => {
    expect(await saveDraft("MESSAGE", "paid", "Hello", "Hello {{name}} {{password}} this is a long enough text", "T")).toMatch(/Unknown placeholder/); expect(await saveDraft("MESSAGE", "paid", "", "Hello {{name}} this is a long enough text ok", "T")).toMatch(/subject/i);
    expect(await saveDraft("MESSAGE", "nope", "Hi there", "Hello {{name}} this is a long enough text ok", "T")).toBe("Unknown template."); expect(await publish("MESSAGE", "placement", "T")).toBe("Save a draft first."); expect(await publish("MESSAGE", "nope", "T")).toBeTruthy();
    expect(await db.template.count({ where: { key: "nope" } })).toBe(0);
  });
  it("messages without a template (other templates, e.g. part payments) are never changed", async () => {
    await saveDraft("MESSAGE", "invoice", "Bill {{invoiceRef}}", "Hello {{name}}, new bill {{invoiceRef}} for {{amount}} ({{description}}).", "T"); await publish("MESSAGE", "invoice", "T"); const a = await student();
    await notifyApplicant(a.id, (x) => COPY.invoice(x, "INV-X", "Tuition", 120000)); const m = await inApp(a.id); expect(m.subject).toBe("Bill INV-X"); expect(m.body).toContain("RWF 120,000 (Tuition)");
    await notifyApplicant(a.id, () => ({ template: "part_paid", subject: "Part payment received", text: "We got a part payment." })); expect((await db.notification.findFirstOrThrow({ where: { applicantId: a.id, template: "part_paid", channel: "IN_APP" } })).subject).toBe("Part payment received"); await resetTemplate("MESSAGE", "invoice");
  });
  it("the admission letter uses published paragraphs and fills the student's details", async () => {
    await resetTemplate("LETTER", "intro"); expect(await letterText({})).toEqual({}); await saveDraft("LETTER", "intro", null, "Welcome {{fullName}} to {{programme}} at {{school}}!", "T"); expect(await letterText({})).toEqual({}); await publish("LETTER", "intro", "T");
    const t = await letterText(letterVars({ fullName: "Aline Uwase", programme: "Personnel Licensing", branch: "Kigali", intake: "January 2027", reference: "TAS-1" })); expect(t.intro).toBe("Welcome Aline Uwase to Personnel Licensing at Timtom Aviation School!");
    const pdf = await buildAdmissionLetter({ reference: "TAS-1", fullName: "Aline Uwase", programme: "Personnel Licensing", branch: "Kigali", intake: "January 2027", session: "Weekday", admittedAt: new Date(), requirements: [] }, t); expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe("%PDF-"); await resetTemplate("LETTER", "intro");
  });
});
