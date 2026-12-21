import type { Role } from "@prisma/client";
export const can = {
  editContent: (r: Role) => ["ADMIN", "ACADEMIC", "MARKETING"].includes(r),
  approve: (r: Role) => ["ADMIN", "ACADEMIC"].includes(r),
  publish: (r: Role) => r === "ADMIN",
  enquiries: (r: Role) => ["ADMIN", "ADMISSIONS", "MARKETING", "BRANCH_MANAGER"].includes(r),
  admissions: (r: Role) => ["ADMIN", "ADMISSIONS", "BRANCH_MANAGER"].includes(r),
  /** Read access to applicant records and invoices (least privilege: no lecturers, marketing or academic staff). */
  viewApplicants: (r: Role) => ["ADMIN", "ADMISSIONS", "BRANCH_MANAGER", "FINANCE"].includes(r),
  /** ADM-09: staff who deal with applicants may ask for a scholarship, discount or sponsorship; only Finance approves. */
  awards: (r: Role) => ["ADMIN", "FINANCE", "ADMISSIONS", "BRANCH_MANAGER"].includes(r),
  finance: (r: Role) => ["ADMIN", "FINANCE"].includes(r),
  /** SYS-04: wording of messages and the admission letter is school-wide, so only the Administrator and Academic Head change it. */
  templates: (r: Role) => ["ADMIN", "ACADEMIC"].includes(r),
  /** SYS-05: bulk import writes many records at once, so only the Administrator may run it. */
  dataImport: (r: Role) => r === "ADMIN",
  /** MON: system health and job logs are for the Administrator. */
  monitoring: (r: Role) => r === "ADMIN",
  /** SYS-03: the audit log shows who changed money, grades, certificates and accounts. */
  audit: (r: Role) => r === "ADMIN",
  reports: (r: Role) => ["ADMIN", "BRANCH_MANAGER", "MARKETING", "ACADEMIC", "FINANCE", "ADMISSIONS"].includes(r),
};
