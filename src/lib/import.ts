import { createHash } from "node:crypto";
import { db } from "./db";
import { parseCsv } from "./lecturers";
import { newReference } from "./reference";
import { audit, type Who } from "./audit";
import { cleanPhone } from "./apply";

/** SYS-05: bring existing students and applicants in from a spreadsheet. Check first, then save; all rows or none. */
export const MAX_BYTES = 2 * 1024 * 1024, MAX_ROWS = 2000;
export const COLUMNS = ["fullName", "email", "phone", "programme", "branch", "intake", "session", "status", "dateOfBirth", "guardianName", "guardianPhone", "educationLevel"] as const;
export const REQUIRED = ["fullName", "email", "phone", "programme", "branch", "intake"] as const;
const STATUSES = ["SUBMITTED", "DOCUMENTS_VERIFIED", "REGISTRATION_PAID", "ADMITTED", "ENROLLED", "REJECTED"] as const;
export const TEMPLATE_CSV = `${COLUMNS.join(",")}\nAline Uwase,aline@example.com,0788123456,PL-01,KGL,January 2027,WEEKDAY,ENROLLED,2001-05-14,,,Secondary school certificate (A2)\n`;

export type ImportRow = { line: number; fullName: string; email: string; phone: string; programmeId: string; branchId: string; intakeId: string; session: "WEEKDAY" | "WEEKEND"; status: (typeof STATUSES)[number]; dateOfBirth: Date | null; guardianName: string | null; guardianPhone: string | null; educationLevel: string | null };
export type Preview = { ok: boolean; errors: { line: number; message: string }[]; rows: ImportRow[]; total: number; byProgramme: Record<string, number>; hash: string };
const fail = (message: string, hash = ""): Preview => ({ ok: false, errors: [{ line: 0, message }], rows: [], total: 0, byProgramme: {}, hash });
export const hashOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** Reads and checks the file without saving anything. Every problem is reported with its line number. */
export async function previewImport(text: string): Promise<Preview> {
  const hash = hashOf(text ?? ""); if (typeof text !== "string" || !text.trim()) return fail("The file is empty.", hash); if (Buffer.byteLength(text) > MAX_BYTES) return fail("The file is too large (2 MB at most).", hash);
  const t = parseCsv(text.replace(/^﻿/, "")); if (t.length < 2) return fail("The file has no data rows.", hash); if (t.length - 1 > MAX_ROWS) return fail(`Too many rows (${MAX_ROWS} at most per file). Split the file.`, hash);
  const head = t[0].map((h) => h.trim()); const missing = REQUIRED.filter((c) => !head.includes(c)); if (missing.length) return fail(`Missing column: ${missing.join(", ")}.`, hash);
  const unknown = head.filter((h) => h && !(COLUMNS as readonly string[]).includes(h)); if (unknown.length) return fail(`Unknown column: ${unknown.join(", ")}.`, hash); if (new Set(head).size !== head.length) return fail("A column appears twice.", hash);
  const [progs, brs, ints] = await Promise.all([db.programme.findMany({ select: { id: true, code: true, slug: true, name: true } }), db.branch.findMany({ select: { id: true, code: true, name: true } }), db.intake.findMany({ select: { id: true, label: true } })]);
  const find = <T extends { id: string }>(list: T[], v: string, keys: (keyof T)[]) => list.find((x) => keys.some((k) => String(x[k] ?? "").toLowerCase() === v.toLowerCase()));
  const errors: Preview["errors"] = [], rows: ImportRow[] = [], seen = new Set<string>(), byProgramme: Record<string, number> = {};
  const emails = [...new Set(t.slice(1).map((r) => (r[head.indexOf("email")] ?? "").trim().toLowerCase()).filter(Boolean))]; const existing = await db.applicant.findMany({ where: { email: { in: emails } }, select: { email: true, programmeId: true, intakeId: true } });
  t.slice(1).forEach((r, i) => {
    const line = i + 2; const g = (c: string) => (r[head.indexOf(c)] ?? "").trim(); const bad = (m: string) => errors.push({ line, message: m });
    const fullName = g("fullName"), email = g("email").toLowerCase(), phone = cleanPhone(g("phone")); let ok = true; const no = (m: string) => { ok = false; bad(m); };
    if (fullName.length < 2 || fullName.length > 120) no("Full name is required (2 to 120 characters)."); if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 160) no("Enter a valid email."); if (phone.replace(/\D/g, "").length < 9 || phone.length > 20) no("Enter a valid phone number.");
    const p = find(progs, g("programme"), ["code", "slug", "name"]); if (!p) no(`Programme not found: "${g("programme").slice(0, 40)}". Use its code, slug or exact name.`); const b = find(brs, g("branch"), ["code", "name"]); if (!b) no(`Branch not found: "${g("branch").slice(0, 40)}".`); const it = find(ints, g("intake"), ["label"]); if (!it) no(`Intake not found: "${g("intake").slice(0, 40)}". Use the intake label exactly.`);
    const sessionRaw = (g("session") || "WEEKDAY").toUpperCase(); if (sessionRaw !== "WEEKDAY" && sessionRaw !== "WEEKEND") no("Session must be WEEKDAY or WEEKEND."); const status = (g("status") || "ENROLLED").toUpperCase(); if (!(STATUSES as readonly string[]).includes(status)) no(`Status must be one of ${STATUSES.join(", ")}.`);
    let dob: Date | null = null; if (g("dateOfBirth")) { dob = /^\d{4}-\d{2}-\d{2}$/.test(g("dateOfBirth")) ? new Date(g("dateOfBirth") + "T00:00:00Z") : null; if (!dob || isNaN(+dob) || dob > new Date() || dob.getUTCFullYear() < 1920) { no("Date of birth must be a real date like 2001-05-14."); dob = null; } }
    if (p && it && email) { const k = `${email}|${p.id}|${it.id}`; if (seen.has(k)) no("The same person, programme and intake appears twice in this file."); else if (existing.some((e) => e.email === email && e.programmeId === p.id && e.intakeId === it.id)) no("This person is already registered for that programme and intake."); seen.add(k); }
    if (ok && p && b && it) { rows.push({ line, fullName, email, phone, programmeId: p.id, branchId: b.id, intakeId: it.id, session: sessionRaw as "WEEKDAY", status: status as ImportRow["status"], dateOfBirth: dob, guardianName: g("guardianName").slice(0, 120) || null, guardianPhone: g("guardianPhone") ? cleanPhone(g("guardianPhone")).slice(0, 20) : null, educationLevel: g("educationLevel").slice(0, 120) || null }); byProgramme[p.name] = (byProgramme[p.name] ?? 0) + 1; }
  });
  return { ok: errors.length === 0, errors: errors.slice(0, 200), rows: errors.length ? [] : rows, total: t.length - 1, byProgramme, hash };
}

/** Saves a file that passes the check. Everything is saved in one transaction, so a failure leaves nothing behind. No messages are sent to the people imported. */
export async function commitImport(who: Who, text: string, fileName = "import.csv"): Promise<string | { created: number; hash: string }> {
  const p = await previewImport(text); if (!p.ok) return p.errors[0] ? `${p.errors[0].line ? `Line ${p.errors[0].line}: ` : ""}${p.errors[0].message}` : "The file did not pass the check.";
  const refs = new Set<string>(); while (refs.size < p.rows.length) refs.add(newReference()); const taken = await db.applicant.findMany({ where: { reference: { in: [...refs] } }, select: { reference: true } }); if (taken.length) return "Could not create unique references. Try again.";
  const list = [...refs];
  const created = await db.$transaction(async (tx) => {
    const made = await tx.applicant.createManyAndReturn({ data: p.rows.map((r, i) => ({ fullName: r.fullName, email: r.email, phone: r.phone, programmeId: r.programmeId, branchId: r.branchId, intakeId: r.intakeId, session: r.session, status: r.status, dateOfBirth: r.dateOfBirth, guardianName: r.guardianName, guardianPhone: r.guardianPhone, educationLevel: r.educationLevel, reference: list[i], source: "Import", ...(r.status === "ADMITTED" || r.status === "ENROLLED" ? { admittedAt: new Date() } : {}) })), select: { id: true } });
    await tx.applicationEvent.createMany({ data: made.map((m) => ({ applicantId: m.id, type: "SYSTEM", actorName: typeof who === "string" ? who : who.name, message: `Imported from ${fileName.slice(0, 80)}` })) }); return made.length;
  }, { timeout: 60000 });
  await audit(who, "import.applicants", "Import", p.hash, `Imported ${created} applicants from ${fileName.slice(0, 80)}`, { file: fileName.slice(0, 80), rows: created, hash: p.hash }); return { created, hash: p.hash };
}
