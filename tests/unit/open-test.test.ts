import { describe, it, expect, afterEach } from "vitest";
import { openTestMode, pickRole, openEmail, OPEN_ROLES } from "@/lib/open-test";

const keep = { m: process.env.OPEN_TEST_MODE, v: process.env.VERCEL_ENV };
afterEach(() => { for (const [k, v] of [["OPEN_TEST_MODE", keep.m], ["VERCEL_ENV", keep.v]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });

describe("open test mode (sign-in off for testing)", () => {
  it("is off unless explicitly switched on", () => { delete process.env.OPEN_TEST_MODE; delete process.env.VERCEL_ENV; expect(openTestMode()).toBe(false); for (const v of ["0", "true", "yes", ""]) { process.env.OPEN_TEST_MODE = v; expect(openTestMode(), v).toBe(false); } });
  it("is on for the exact value 1 on preview and local runs", () => { process.env.OPEN_TEST_MODE = "1"; delete process.env.VERCEL_ENV; expect(openTestMode()).toBe(true); process.env.VERCEL_ENV = "preview"; expect(openTestMode()).toBe(true); process.env.VERCEL_ENV = "development"; expect(openTestMode()).toBe(true); });
  it("is ALWAYS off on Vercel Production, even when the switch is set", () => { process.env.OPEN_TEST_MODE = "1"; process.env.VERCEL_ENV = "production"; expect(openTestMode()).toBe(false); });
  it("only accepts known roles and falls back to administrator", () => { expect(pickRole("FINANCE")).toBe("FINANCE"); expect(pickRole("LECTURER")).toBe("LECTURER"); for (const bad of ["", "root", "admin", null, undefined, "ADMIN; DROP"]) expect(pickRole(bad)).toBe("ADMIN"); expect(OPEN_ROLES).toHaveLength(7); });
  it("test accounts use an address that cannot receive mail", () => { expect(openEmail("BRANCH_MANAGER")).toBe("open-branch-manager@open-test.local"); for (const r of OPEN_ROLES) expect(openEmail(r)).toMatch(/^open-[a-z-]+@open-test\.local$/); });
});
