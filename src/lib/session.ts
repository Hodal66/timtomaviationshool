import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { OPEN_COOKIE, openEmail, openTestMode, pickRole } from "./open-test";

const COOKIE = "tas_session";
const key = () => new TextEncoder().encode(process.env.AUTH_SECRET ?? "");

export type Session = { uid: string; name: string; role: Role };

export async function createSession(s: Session) {
  if (!process.env.AUTH_SECRET) throw new Error("AUTH_SECRET is not set");
  const token = await new SignJWT({ ...s }).setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("8h").sign(key());
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 8 * 3600 });
}
export async function destroySession() { (await cookies()).delete(COOKIE); }
const label = (r: string) => (r === "ADMIN" ? "Administrator" : r.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()));
/** Open test mode only (never Production): a stand-in account for the chosen role, created on first use. */
async function openSession(): Promise<Session> {
  const role = pickRole((await cookies()).get(OPEN_COOKIE)?.value); const email = openEmail(role);
  const u = await db.user.upsert({ where: { email }, update: { active: true }, create: { email, name: `Test ${label(role)}`, role, passwordHash: "open-test-no-password", active: true } });
  return { uid: u.id, name: u.name, role: u.role };
}
export async function getSession(): Promise<Session | null> {
  if (openTestMode()) return openSession();
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t || !process.env.AUTH_SECRET) return null;
  try { const { payload } = await jwtVerify(t, key()); return payload as unknown as Session; } catch { return null; }
}
