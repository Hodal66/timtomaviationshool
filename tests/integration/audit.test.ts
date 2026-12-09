import { describe, it, expect } from "vitest";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { audit, withAudit, listAudit } from "@/lib/audit";
import { changePassword } from "@/lib/account";
import { setActive, createLecturer, type Actor } from "@/lib/lecturers";

let n = 0; const u = () => `${Date.now().toString(36)}${n++}`;
const acad: Actor = { uid: "acad-" + u(), name: "Academic Head", role: "ACADEMIC" };
describe("audit log (SYS-03)", () => {
  it("writes who, what and when, redacting secrets, and never throws", async () => {
    const id = "rec-" + u(); await audit({ uid: "u1", name: "Tester", role: "FINANCE" }, "test.action", "Invoice", id, "Did a thing", { reference: "R1", password: "hunter2", bankName: "BK" });
    const r = await db.auditLog.findFirstOrThrow({ where: { entityId: id } }); expect([r.actorName, r.actorRole, r.action, r.entity, r.summary]).toEqual(["Tester", "FINANCE", "test.action", "Invoice", "Did a thing"]); expect(JSON.stringify(r.detail)).not.toMatch(/hunter2|"BK"/); expect((r.detail as { reference: string }).reference).toBe("R1");
    await expect(audit("System", "x", "X", null, "y".repeat(900))).resolves.toBeUndefined(); expect((await db.auditLog.findFirstOrThrow({ where: { action: "x", actorName: "System" }, orderBy: { at: "desc" } })).summary.length).toBe(500);
  });
  it("withAudit logs a success, skips a refusal (a returned message), and lets an error through without logging", async () => {
    const id = "w-" + u(); const ok = withAudit(async (_a: Actor, x: string) => (x === "bad" ? "Not allowed." : null), { action: "wrap.test", entity: "Thing", who: (a) => a[0], id: (a) => a[1], summary: (a) => `Did ${a[1]}` });
    expect(await ok(acad, id)).toBeNull(); expect(await ok(acad, "bad")).toBe("Not allowed."); expect(await db.auditLog.count({ where: { action: "wrap.test", entityId: id } })).toBe(1); expect(await db.auditLog.count({ where: { action: "wrap.test", entityId: "bad" } })).toBe(0);
    const boom = withAudit(async () => { throw new Error("boom"); }, { action: "wrap.boom", entity: "Thing", who: () => "System", id: () => id, summary: () => "no" }); await expect(boom()).rejects.toThrow("boom"); expect(await db.auditLog.count({ where: { action: "wrap.boom" } })).toBe(0);
    const obj = withAudit(async () => ({ number: "N-" + id }), { action: "wrap.obj", entity: "Thing", who: () => "System", id: (_a, r) => r.number, summary: (_a, r) => `made ${r.number}` }); await obj(); expect((await db.auditLog.findFirstOrThrow({ where: { action: "wrap.obj" }, orderBy: { at: "desc" } })).entityId).toBe("N-" + id);
  });
  it("the real actions are logged: creating, archiving and reactivating a lecturer", async () => {
    const r = await createLecturer(acad, { name: "Audit Lect", email: `al.${u()}@test.local`, password: "a-long-password-1" }); expect(typeof r).toBe("object"); const id = (r as { id: string }).id;
    expect(await setActive(acad, id, false)).toBeNull(); expect(await setActive(acad, id, true)).toBeNull(); expect(await setActive(acad, "missing", true)).toMatch(/not found|Not allowed|Lecturer/i);
    const rows = await db.auditLog.findMany({ where: { entityId: id }, orderBy: { at: "asc" } }); expect(rows.map((x) => x.action)).toEqual(["lecturer.create", "user.active", "user.active"]); expect(rows.map((x) => x.summary)).toEqual(["Lecturer account created", "Account archived", "Account reactivated"]); expect(rows[0].actorName).toBe("Academic Head");
  });
  it("lists newest first and filters by text, type, person and date", async () => {
    const k = u(); await audit("Filter Person " + k, "f.a", "Certificate", "C-" + k, "Certificate revoked " + k); await audit("Someone", "f.b", "Invoice", "I-" + k, "Payment " + k);
    expect((await listAudit({ q: k })).map((r) => r.entity).sort()).toEqual(["Certificate", "Invoice"]); expect((await listAudit({ q: k, entity: "Invoice" })).length).toBe(1); expect((await listAudit({ actor: "filter person " + k })).length).toBe(1);
    expect((await listAudit({ q: k, from: "2099-01-01" })).length).toBe(0); expect((await listAudit({ q: k, from: "2020-01-01", to: "2099-01-01" })).length).toBe(2);
  });
  it("a staff member changes their own password: current one required, rules enforced, attempts limited, change logged", async () => {
    const email = `pw.${u()}@test.local`; const user = await db.user.create({ data: { email, name: "Pw Tester", role: "FINANCE", passwordHash: await bcrypt.hash("Old-Pass-12345", 4) } });
    expect(await changePassword(user.id, "wrong", "New-Pass-67890x", "New-Pass-67890x")).toMatch(/current password is not correct/); expect(await changePassword(user.id, "Old-Pass-12345", "short", "short")).toMatch(/12 characters/);
    expect(await changePassword(user.id, "Old-Pass-12345", "New-Pass-67890x", "different-67890x")).toMatch(/not the same/); expect(await changePassword(user.id, "Old-Pass-12345", "Old-Pass-12345", "Old-Pass-12345")).toMatch(/not used/);
    expect(await changePassword(user.id, "Old-Pass-12345", "New-Pass-67890x", "New-Pass-67890x")).toBeNull(); const after = await db.user.findUniqueOrThrow({ where: { id: user.id } }); expect(await bcrypt.compare("New-Pass-67890x", after.passwordHash)).toBe(true); expect(await bcrypt.compare("Old-Pass-12345", after.passwordHash)).toBe(false);
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "account.password", entityId: user.id } }); expect(JSON.stringify(log)).not.toMatch(/New-Pass|Old-Pass/); expect(await changePassword("missing", "a", "b", "c")).toMatch(/not found/);
    const x = await db.user.create({ data: { email: `pw2.${u()}@test.local`, name: "Locker", role: "FINANCE", passwordHash: await bcrypt.hash("Right-Pass-12345", 4) } }); for (let i = 0; i < 5; i++) await changePassword(x.id, "nope", "New-Pass-67890x", "New-Pass-67890x"); expect(await changePassword(x.id, "Right-Pass-12345", "New-Pass-67890x", "New-Pass-67890x")).toMatch(/Too many wrong attempts/);
    const o = await db.user.create({ data: { email: `open.${u()}@open-test.local`, name: "Open", role: "ADMIN", passwordHash: "open-test-no-password" } }); expect(await changePassword(o.id, "x", "New-Pass-67890x", "New-Pass-67890x")).toMatch(/open test mode/);
  });
});
