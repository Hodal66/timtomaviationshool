import { describe, it, expect, afterEach } from "vitest";
import { db } from "./db";
import { getSession } from "@/lib/session";

const keep = { m: process.env.OPEN_TEST_MODE, v: process.env.VERCEL_ENV, s: process.env.AUTH_SECRET };
afterEach(() => { for (const [k, v] of [["OPEN_TEST_MODE", keep.m], ["VERCEL_ENV", keep.v], ["AUTH_SECRET", keep.s]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });

describe("open test mode session", () => {
  it("gives no session without sign-in when the mode is off", async () => { delete process.env.OPEN_TEST_MODE; process.env.AUTH_SECRET = "x".repeat(40); expect(await getSession()).toBeNull(); });
  it("gives a stand-in administrator when on, and creates the account once", async () => {
    process.env.OPEN_TEST_MODE = "1"; delete process.env.VERCEL_ENV; const a = await getSession(); expect(a).toMatchObject({ role: "ADMIN", name: "Test Administrator" }); const b = await getSession(); expect(b?.uid).toBe(a?.uid);
    const u = await db.user.findUniqueOrThrow({ where: { id: a!.uid } }); expect([u.email, u.role, u.active]).toEqual(["open-admin@open-test.local", "ADMIN", true]); expect(await db.user.count({ where: { email: "open-admin@open-test.local" } })).toBe(1);
  });
  it("never opens on Production", async () => { process.env.OPEN_TEST_MODE = "1"; process.env.VERCEL_ENV = "production"; process.env.AUTH_SECRET = "x".repeat(40); expect(await getSession()).toBeNull(); });
});
