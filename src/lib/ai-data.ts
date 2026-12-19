import { db } from "./db";
import { ENQUIRY } from "./leads";
import { bw, viaApplicant, branchScope } from "./scope";

/** Counts only: no names, no contact details. Scoped to the signed-in person's branches like the Executive page. */
export async function summaryFacts(me: Parameters<typeof branchScope>[0], days = 30) {
  const b = await branchScope(me); const from = new Date(Date.now() - days * 864e5), range = { gte: from };
  const [byStatus, enquiries, newEnq, paid, pending, views, clicks, byCourse, courses] = await Promise.all([
    db.applicant.groupBy({ by: ["status"], where: { createdAt: range, ...bw(b) }, _count: true }),
    db.lead.count({ where: { createdAt: range, ...ENQUIRY } }),
    db.lead.count({ where: { status: "NEW", ...ENQUIRY } }),
    db.invoice.aggregate({ _sum: { amountMinor: true }, where: { status: "PAID", paidAt: range, ...viaApplicant(b) } }),
    db.invoice.aggregate({ _sum: { amountMinor: true }, _count: true, where: { status: "PENDING", ...viaApplicant(b) } }),
    db.pageEvent.count({ where: { type: "PAGE_VIEW", createdAt: range } }),
    db.pageEvent.count({ where: { type: "APPLY_CLICK", createdAt: range } }),
    db.applicant.groupBy({ by: ["programmeId"], where: { createdAt: range, ...bw(b) }, _count: true, orderBy: { _count: { programmeId: "desc" } }, take: 5 }),
    db.programme.findMany({ select: { id: true, name: true } }),
  ]);
  return {
    periodDays: days,
    applicationsByStatus: Object.fromEntries(byStatus.map((x) => [x.status, x._count])),
    applicationsTotal: byStatus.reduce((a, x) => a + x._count, 0),
    enquiriesInPeriod: enquiries, enquiriesWaitingForReply: newEnq,
    paidRWF: paid._sum.amountMinor ?? 0, unpaidInvoices: pending._count, unpaidRWF: pending._sum.amountMinor ?? 0,
    websitePageViews: views, applyNowClicks: clicks,
    topProgrammesByApplications: byCourse.map((c) => ({ programme: courses.find((x) => x.id === c.programmeId)?.name ?? "?", applications: c._count })),
  };
}
