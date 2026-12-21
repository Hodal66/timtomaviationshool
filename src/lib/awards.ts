import { db } from "./db";
import { audit, type Who } from "./audit";
import { outstandingOn } from "./finance";

/** ADM-09: scholarships, discounts and sponsorship. One person asks, a different Finance person decides, and approval lowers the unpaid tuition. */
export const AWARD_TYPES = ["SCHOLARSHIP", "DISCOUNT", "SPONSORSHIP"] as const;
export const MODES = ["PERCENT", "FIXED"] as const;
export type AwardInput = { applicantRef: string; type: string; mode: string; value: number; sponsor?: string; reason: string };
const money = (n: number) => `RWF ${n.toLocaleString("en-US")}`;
const who = (w: Who) => (typeof w === "string" ? { uid: undefined, name: w } : { uid: w.uid, name: w.name });

const tuitionOf = (applicantId: string) => db.invoice.findMany({ where: { applicantId, kind: "TUITION", status: { not: "CANCELLED" } }, include: { payments: true }, orderBy: { installment: "asc" } });
const totalDue = (inv: Awaited<ReturnType<typeof tuitionOf>>) => inv.reduce((n, i) => n + outstandingOn(i), 0);
/** The amount an award is worth today, never more than what is still unpaid on the tuition. */
export function worthOf(a: { mode: string; value: number }, fee: number, due: number) { const raw = a.mode === "PERCENT" ? Math.floor((fee * a.value) / 100) : a.value; return Math.max(0, Math.min(raw, due)); }

export async function requestAward(i: AwardInput, by: Who): Promise<string | null> {
  const w = who(by); const ref = i.applicantRef.trim();
  if (!AWARD_TYPES.includes(i.type as never)) return "Choose scholarship, discount or sponsorship.";
  if (!MODES.includes(i.mode as never)) return "Choose a percentage or a fixed amount.";
  if (!Number.isInteger(i.value) || i.value <= 0) return "Enter a whole number above zero.";
  if (i.mode === "PERCENT" && i.value > 100) return "A percentage cannot be above 100.";
  if (i.reason.trim().length < 5) return "Give a reason, so the approver can decide.";
  if (i.type === "SPONSORSHIP" && !i.sponsor?.trim()) return "Name the sponsor.";
  const a = await db.applicant.findFirst({ where: { reference: ref }, include: { programme: true } }); if (!a) return "No applicant has that reference.";
  const inv = await tuitionOf(a.id); if (!inv.length) return "This applicant has no tuition invoice yet. Set the tuition plan first.";
  if (await db.award.findFirst({ where: { applicantId: a.id, status: "REQUESTED" } })) return "There is already a request waiting for a decision for this applicant.";
  if (worthOf(i, a.programme.feeRwf ?? 0, totalDue(inv)) <= 0) return "There is nothing left to reduce on the tuition.";
  const r = await db.award.create({ data: { applicantId: a.id, type: i.type, mode: i.mode, value: i.value, sponsor: i.sponsor?.trim() || null, reason: i.reason.trim().slice(0, 500), requestedById: w.uid ?? null, requestedBy: w.name } });
  await audit(by, "award.request", "Award", r.id, `${i.type.toLowerCase()} requested for ${a.reference}: ${i.mode === "PERCENT" ? i.value + "%" : money(i.value)}`);
  return null;
}

export async function decideAward(id: string, approve: boolean, note: string, by: Who): Promise<string | null> {
  const w = who(by); const r = await db.award.findUnique({ where: { id }, include: { applicant: { include: { programme: true } } } });
  if (!r) return "That request was not found."; if (r.status !== "REQUESTED") return "That request has already been decided.";
  if (w.uid && r.requestedById === w.uid) return "Someone else must decide a request you made.";
  if (!approve && note.trim().length < 3) return "Say why it is refused.";
  let applied = 0;
  if (approve) {
    const inv = await tuitionOf(r.applicantId); applied = worthOf(r, r.applicant.programme.feeRwf ?? 0, totalDue(inv));
    if (applied <= 0) return "There is nothing left to reduce on the tuition.";
    let left = applied;
    await db.$transaction(async (tx) => {
      for (const i of [...inv].reverse()) { // the last installments are reduced first, and paid money is never touched
        if (left <= 0) break; const cut = Math.min(left, outstandingOn(i)); if (cut <= 0) continue; left -= cut;
        const amount = i.amountMinor - cut; const paid = i.payments.filter((p) => p.status !== "UNMATCHED").reduce((n, p) => n + (p.valueRwf ?? p.amountMinor), 0);
        await tx.invoice.update({ where: { id: i.id }, data: { amountMinor: amount, ...(paid >= amount ? { status: "PAID", paidAt: new Date() } : {}), description: i.description.includes("(after award)") ? i.description : i.description + " (after award)" } });
      }
      await tx.award.update({ where: { id }, data: { status: "APPROVED", decidedById: w.uid ?? null, decidedBy: w.name, decidedAt: new Date(), decisionNote: note.trim().slice(0, 500) || null, appliedRwf: applied } });
      await tx.applicationEvent.create({ data: { applicantId: r.applicantId, type: "PAYMENT", actorName: w.name, message: `${r.type.charAt(0) + r.type.slice(1).toLowerCase()} approved: tuition reduced by ${money(applied)}.` } });
    });
  } else {
    await db.award.update({ where: { id }, data: { status: "REJECTED", decidedById: w.uid ?? null, decidedBy: w.name, decidedAt: new Date(), decisionNote: note.trim().slice(0, 500) } });
  }
  await audit(by, approve ? "award.approve" : "award.reject", "Award", id, `${r.type.toLowerCase()} for ${r.applicant.reference} ${approve ? "approved, tuition reduced by " + money(applied) : "refused"}`);
  return null;
}

/** Awards are looked up for the screen with the applicant's branch filter applied by the caller. */
export const listAwards = (where: object = {}) => db.award.findMany({ where, include: { applicant: { select: { fullName: true, reference: true, branch: { select: { name: true } } } } }, orderBy: { createdAt: "desc" }, take: 300 });
