import { describe, it, expect } from "vitest";
import { db } from "./db";
import { previewImport, commitImport, COLUMNS, TEMPLATE_CSV, MAX_ROWS } from "@/lib/import";

let n = 0; const u = () => `${Date.now().toString(36)}${n++}`;
const H = COLUMNS.join(",");
async function refs() {
  const prog = await db.programme.create({ data: { code: "IMP" + u(), name: "Import Programme " + u(), type: "CERTIFICATE", status: "DRAFT", modules: [] } }); const br = await db.branch.findFirstOrThrow(); const it = await db.intake.findFirstOrThrow({ orderBy: { startsOn: "asc" } }); return { prog, br, it };
}
const row = (o: Record<string, string>) => COLUMNS.map((c) => (o[c] ?? "").includes(",") ? `"${o[c]}"` : (o[c] ?? "")).join(",");
describe("data import (SYS-05)", () => {
  it("the downloadable template passes the column check and its sample row names things that exist only if the data matches", async () => {
    const p = await previewImport(TEMPLATE_CSV); expect(p.errors.some((e) => /column/i.test(e.message))).toBe(false); expect(p.total).toBe(1);
  });
  it("a clean file is previewed without saving anything, then saved all together with references, events and an audit entry, and sends no messages", async () => {
    const { prog, br, it } = await refs(); const e1 = `i1${u()}@example.com`, e2 = `i2${u()}@example.com`;
    const csv = `${H}\n${row({ fullName: "Imported One", email: e1, phone: "0788 111 222", programme: prog.code, branch: br.code, intake: it.label, dateOfBirth: "2000-02-03" })}\n${row({ fullName: "Imported, Two", email: e2.toUpperCase(), phone: "+250788333444", programme: prog.name, branch: br.name, intake: it.label, session: "weekend", status: "admitted", guardianName: "Parent X", guardianPhone: "0788 000 111" })}\n`;
    const p = await previewImport(csv); expect(p.ok).toBe(true); expect(p.rows.length).toBe(2); expect(p.byProgramme[prog.name]).toBe(2); expect(await db.applicant.count({ where: { email: { in: [e1, e2] } } })).toBe(0);
    const r = await commitImport({ uid: "a1", name: "Admin", role: "ADMIN" }, csv, "students.csv"); expect(r).toMatchObject({ created: 2 });
    const a = await db.applicant.findMany({ where: { email: { in: [e1, e2] } }, orderBy: { fullName: "asc" } }); expect(a.length).toBe(2); expect(a[0]).toMatchObject({ fullName: "Imported One", status: "ENROLLED", source: "Import", session: "WEEKDAY", phone: "0788111222" }); expect(a[1]).toMatchObject({ fullName: "Imported, Two", status: "ADMITTED", session: "WEEKEND", guardianName: "Parent X", phone: "+250788333444" });
    expect(a.every((x) => /^TAS-\d{4}-[A-Z0-9]{5}$/.test(x.reference!))).toBe(true); expect(a[0].admittedAt).not.toBeNull(); expect(await db.applicationEvent.count({ where: { applicantId: { in: a.map((x) => x.id) }, message: "Imported from students.csv" } })).toBe(2);
    expect(await db.notification.count({ where: { applicantId: { in: a.map((x) => x.id) } } })).toBe(0); const log = await db.auditLog.findFirstOrThrow({ where: { action: "import.applicants", entityId: p.hash } }); expect(log.summary).toBe("Imported 2 applicants from students.csv"); expect(log.actorName).toBe("Admin");
    expect(await commitImport("Admin", csv)).toMatch(/Line 2: This person is already registered/); expect(await db.applicant.count({ where: { email: { in: [e1, e2] } } })).toBe(2);
  });
  it("reports every problem with its line number and saves nothing when any row is wrong", async () => {
    const { prog, br, it } = await refs(); const ok = `ok${u()}@example.com`;
    const csv = `${H}\n${row({ fullName: "Good Person", email: ok, phone: "0788111222", programme: prog.code, branch: br.code, intake: it.label })}\n${row({ fullName: "X", email: "nope", phone: "12", programme: "NOPE", branch: "NOBRANCH", intake: "Never 1999", session: "NIGHT", status: "KING", dateOfBirth: "2999-01-01" })}\n${row({ fullName: "Dup Person", email: ok, phone: "0788111222", programme: prog.code, branch: br.code, intake: it.label })}\n`;
    const p = await previewImport(csv); expect(p.ok).toBe(false); expect(p.rows).toEqual([]); const lines = p.errors.map((e) => e.line); expect(lines).toContain(3); expect(lines).toContain(4);
    const msgs = p.errors.filter((e) => e.line === 3).map((e) => e.message).join("|"); for (const m of [/Full name/, /valid email/, /valid phone/, /Programme not found/, /Branch not found/, /Intake not found/, /Session must be/, /Status must be/, /Date of birth/]) expect(msgs).toMatch(m);
    expect(p.errors.find((e) => e.line === 4)!.message).toMatch(/twice/); expect(typeof (await commitImport("Admin", csv))).toBe("string"); expect(await db.applicant.count({ where: { email: ok } })).toBe(0);
  });
  it("refuses bad files: wrong columns, unknown columns, empty, oversized, too many rows", async () => {
    expect((await previewImport("")).errors[0].message).toMatch(/empty/); expect((await previewImport(`fullName,email\nA,b@c.d`)).errors[0].message).toMatch(/Missing column: phone, programme, branch, intake/);
    expect((await previewImport(`${H},salary\n`)).errors[0].message).toMatch(/no data rows|Unknown column/); expect((await previewImport(`${H},salary\nx,x,x,x,x,x,x,x,x,x,x,x,9`)).errors[0].message).toMatch(/Unknown column: salary/); expect((await previewImport(`${H},email\nx`)).errors[0].message).toMatch(/twice/);
    expect((await previewImport(`${H}\n` + "a".repeat(2 * 1024 * 1024 + 1))).errors[0].message).toMatch(/too large/); expect((await previewImport(`${H}\n` + Array(MAX_ROWS + 1).fill("x").join("\n"))).errors[0].message).toMatch(/Too many rows/);
  });
  it("text that looks like a formula or HTML is stored as plain text and does not change the record's meaning", async () => {
    const { prog, br, it } = await refs(); const e = `f${u()}@example.com`; const csv = `${H}\n${row({ fullName: "=HYPERLINK(1)<b>x</b>", email: e, phone: "0788111222", programme: prog.code, branch: br.code, intake: it.label })}\n`; expect(await commitImport("Admin", csv)).toMatchObject({ created: 1 });
    expect((await db.applicant.findFirstOrThrow({ where: { email: e } })).fullName).toBe("=HYPERLINK(1)<b>x</b>");
  });
});
