import bcrypt from "bcryptjs";
import { db } from "./db";
import { audit } from "./audit";
import { limited, exhausted } from "./ratelimit";

export const MIN_PASSWORD = 12;
/** Why a new password is not acceptable, or null. */
export function passwordProblem(pw: string, ctx: { email?: string; name?: string; current?: string } = {}): string | null {
  if (pw.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`; if (pw.length > 200) return "That password is too long.";
  if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) return "Use letters and at least one number.";
  if (ctx.current && pw === ctx.current) return "Choose a password you have not used here before.";
  const local = (ctx.email ?? "").split("@")[0].toLowerCase(); if (local.length >= 4 && pw.toLowerCase().includes(local)) return "Do not put your email name in the password.";
  if (/^(.)\1+$/.test(pw) || /password|123456|qwerty/i.test(pw)) return "That password is too easy to guess.";
  return null;
}
/** A staff member changes their own password. They must know the current one; wrong guesses are limited. */
export async function changePassword(userId: string, current: string, next: string, confirm: string): Promise<string | null> {
  const key = `pw-change:${userId}`; if (exhausted(key, 5)) return "Too many wrong attempts. Wait 15 minutes and try again.";
  const u = await db.user.findUnique({ where: { id: userId } }); if (!u || !u.active) return "Account not found.";
  if (u.passwordHash === "open-test-no-password") return "Password sign-in is switched off while open test mode is on.";
  if (!(await bcrypt.compare(current, u.passwordHash))) { limited(key, 5, 15 * 60e3); return "Your current password is not correct."; }
  if (next !== confirm) return "The two new passwords are not the same."; const why = passwordProblem(next, { email: u.email, name: u.name, current }); if (why) return why;
  await db.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(next, 12) } }); await audit({ uid: u.id, name: u.name, role: u.role }, "account.password", "User", u.id, "Changed their own password"); return null;
}
