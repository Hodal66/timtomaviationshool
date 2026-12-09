import { db } from "./db";

/**
 * SYS-01: branch-based access. Branch managers and admissions staff who have a branch assigned see only that branch's applicants,
 * invoices, messages, requests, tickets and certificates. Everyone else is organisation-wide (administrator, Head of Academics, finance, marketing)
 * or limited by their classes (lecturers). A branch manager with no branch assigned sees everything until an administrator assigns one.
 */
export const BRANCH_BOUND = ["BRANCH_MANAGER", "ADMISSIONS"];
export async function branchScope(s: { uid: string; role: string } | null): Promise<string | null> {
  if (!s || !BRANCH_BOUND.includes(s.role)) return null;
  return (await db.user.findUnique({ where: { id: s.uid }, select: { branchId: true } }))?.branchId ?? null;
}
/** For tables that have their own branchId (applicants, class groups, rooms). */
export const bw = (b: string | null) => (b ? { branchId: b } : {});
/** For tables that point to an applicant (invoices, payments, notifications, tickets, requests). */
export const viaApplicant = (b: string | null) => (b ? { applicant: { branchId: b } } : {});
/** For certificates, which point to their holder. */
export const viaHolder = (b: string | null) => (b ? { holder: { branchId: b } } : {});
export async function mayUseApplicant(s: { uid: string; role: string } | null, applicantId: string): Promise<boolean> {
  const b = await branchScope(s); if (!b) return true;
  return !!(await db.applicant.findFirst({ where: { id: applicantId, branchId: b }, select: { id: true } }));
}
