import { describe, it, expect } from "vitest";
import { redact } from "@/lib/audit";
import { passwordProblem } from "@/lib/account";

describe("audit log: secrets never get written", () => {
  it("hides passwords, tokens, hashes, bank and account numbers and codes at any depth", () => {
    const r = redact({ name: "A", password: "x", nested: { passwordHash: "h", accountNumber: "123", bankName: "BK", authToken: "t", otp: "1", code: "9", ok: 1 }, list: [{ secret: "s", fine: "v" }] }) as Record<string, unknown>;
    expect(JSON.stringify(r)).not.toMatch(/"x"|"h"|"123"|"BK"|"t"|"s"|"9"/); expect(r.name).toBe("A"); expect((r.nested as Record<string, unknown>).ok).toBe(1); expect(((r.list as unknown[])[0] as Record<string, unknown>).fine).toBe("v");
  });
  it("keeps long text and large objects bounded", () => { const r = redact({ t: "x".repeat(1000), many: Array.from({ length: 50 }, (_, i) => i) }) as { t: string; many: number[] }; expect(r.t.length).toBe(300); expect(r.many).toHaveLength(20); });
});
describe("password rules for staff", () => {
  it("needs 12 characters, letters and a number", () => { expect(passwordProblem("short1")).toMatch(/12 characters/); expect(passwordProblem("onlylettersandmore")).toMatch(/number/); expect(passwordProblem("123456789012345")).toMatch(/letters/); expect(passwordProblem("Gentle-Rain-4-Kigali")).toBeNull(); });
  it("refuses the current password, the email name, and easy ones", () => { expect(passwordProblem("Same-Pass-12345", { current: "Same-Pass-12345" })).toMatch(/not used/); expect(passwordProblem("jean.claude-2026-ok", { email: "jean.claude@school.rw" })).toMatch(/email name/); expect(passwordProblem("password12345678")).toMatch(/easy to guess/); expect(passwordProblem("aaaaaaaaaaaa1")).toBeNull(); expect(passwordProblem("a".repeat(250))).toMatch(/too long/); });
});
