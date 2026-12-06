import { Prisma, type PrismaClient } from "@prisma/client";

/** What the demo seed creates. Used to find (and only find) those records again. */
export const DEMO_MARKERS = {
  applicantNames: ["Aline Uwase", "Diane Mukamana", "Eric Habimana", "Patrick Nshuti", "Grace Iradukunda", "Moise Kabera"],
  paymentRefs: ["TAS-A0412", "TAS-A0413", "TAS-A0418", "TAS-A0421"],
  certificateNumbers: ["TAS-2027-004281", "TAS-2026-003990"],
  lecturerEmails: ["kamali@lecturers.tas.invalid", "mukeshimana@lecturers.tas.invalid"],
  roomNames: ["Room 2", "Room 3", "Lab 1"],
  groupName: "IATA Ground Ops · Kigali · Jul 2027 · Weekday",
  /** The seed also adds one payment nobody has claimed. It is created within seconds of the demo applicants. */
  unmatched: { amountMinor: 75000, channel: "AIRTEL_MONEY" } as { amountMinor: number; channel: Prisma.PaymentWhereInput["channel"] } | null,
};
export type Markers = typeof DEMO_MARKERS;
export type CleanupReport = { applicants: number; payments: number; certificates: number; slots: number; groups: number; rooms: number; lecturers: number; kept: string[]; refused: string | null; applied: boolean };

/** Names of the list relations of a model, with the model they point to. */
function relations(model: string) { const m = Prisma.dmmf.datamodel.models.find((x) => x.name === model); return (m?.fields ?? []).filter((f) => f.kind === "object" && f.isList).map((f) => ({ name: f.name, type: f.type })); }
async function busy(db: PrismaClient, model: "applicant" | "user" | "room", ids: string[], allowed: string[]) {
  const rels = relations(model === "applicant" ? "Applicant" : model === "user" ? "User" : "Room").filter((r) => !allowed.includes(r.type)); if (!ids.length || !rels.length) return [] as string[];
  const select = Object.fromEntries(rels.map((r) => [r.name, true]));
  const rows = await (db[model] as unknown as { findMany: (a: unknown) => Promise<{ id: string; _count: Record<string, number> }[]> }).findMany({ where: { id: { in: ids } }, select: { id: true, _count: { select: select } } });
  return rows.flatMap((r) => Object.entries(r._count).filter(([, n]) => n > 0).map(([k, n]) => `${model} ${r.id} still has ${n} ${k}`));
}

/**
 * Removes the records the demo seed created, and nothing else. Dry run unless apply is true.
 * It refuses (and changes nothing) if any demo applicant or lecturer has activity beyond what the seed made:
 * a demo record that real staff have worked on is kept for a person to decide.
 */
export async function cleanDemoData(db: PrismaClient, o: { apply?: boolean; markers?: Markers } = {}): Promise<CleanupReport> {
  const mk = o.markers ?? DEMO_MARKERS; const rep: CleanupReport = { applicants: 0, payments: 0, certificates: 0, slots: 0, groups: 0, rooms: 0, lecturers: 0, kept: [], refused: null, applied: false };
  // Seed applicants have no reference, email or phone. Real applications always do.
  const apps = await db.applicant.findMany({ where: { fullName: { in: mk.applicantNames }, reference: null, email: null, phone: null }, select: { id: true, createdAt: true } });
  const appIds = apps.map((a) => a.id); const problems = await busy(db, "applicant", appIds, ["Payment", "Certificate"]);
  if (problems.length) return { ...rep, refused: `Not removed, someone has worked on demo records: ${problems.join("; ")}` };
  const first = apps.length ? new Date(Math.min(...apps.map((a) => +a.createdAt)) - 5e3) : null, last = apps.length ? new Date(Math.max(...apps.map((a) => +a.createdAt)) + 10e3) : null;
  const payWhere: Prisma.PaymentWhereInput = { OR: [{ applicantId: { in: appIds } }, ...(first && last && mk.unmatched ? [{ applicantId: null, reference: null, channel: mk.unmatched.channel, status: "UNMATCHED" as const, amountMinor: mk.unmatched.amountMinor, paidAt: { gte: first, lte: last } }] : []), { reference: { in: mk.paymentRefs }, applicantId: { in: appIds } }] };
  const certWhere: Prisma.CertificateWhereInput = { holderId: { in: appIds }, number: { in: mk.certificateNumbers } };
  const group = await db.classGroup.findUnique({ where: { name: mk.groupName }, select: { id: true, _count: { select: { students: true } } } });
  const lecturers = await db.user.findMany({ where: { email: { in: mk.lecturerEmails }, role: "LECTURER" }, select: { id: true } }); const lecIds = lecturers.map((l) => l.id);
  let slotIds: string[] = [];
  if (group) {
    const slots = await db.timetableSlot.findMany({ where: { groupId: group.id }, select: { id: true, lecturerId: true, _count: { select: { sessions: true, lessonReports: true, substituteAsks: true } } } });
    const foreign = slots.filter((s) => !lecIds.includes(s.lecturerId)), used = slots.filter((s) => s._count.sessions + s._count.lessonReports + s._count.substituteAsks > 0);
    const otherStudents = await db.applicant.count({ where: { classGroupId: group.id, id: { notIn: appIds } } });
    if (foreign.length || used.length || otherStudents) rep.kept.push(`Demo class group kept: ${foreign.length} slots taught by others, ${used.length} slots with attendance or reports, ${otherStudents} non-demo students attached.`); else slotIds = slots.map((s) => s.id);
  }
  const payments = await db.payment.count({ where: payWhere }), certs = await db.certificate.count({ where: certWhere });
  Object.assign(rep, { applicants: appIds.length, payments, certificates: certs, slots: slotIds.length, groups: group && slotIds.length >= 0 && !rep.kept.some((k) => k.startsWith("Demo class group")) ? 1 : 0 });
  const rooms = await db.room.findMany({ where: { name: { in: mk.roomNames }, branch: { code: "KGL" } }, select: { id: true, name: true, _count: { select: { slots: true } } } });
  const roomIds = rooms.filter((r) => r._count.slots === 0 || (rep.groups === 1 && r._count.slots <= slotIds.length)).map((r) => r.id);
  // Rooms and lecturers go only if nothing but the demo slots we are about to remove refers to them.
  const slotsOfRooms = roomIds.length ? await db.timetableSlot.findMany({ where: { roomId: { in: roomIds } }, select: { id: true } }) : []; const roomsBlocked = slotsOfRooms.some((s) => !slotIds.includes(s.id));
  const goRooms = roomsBlocked ? [] : roomIds; if (roomsBlocked) rep.kept.push("Demo rooms kept: other classes use them.");
  const slotsOfLec = lecIds.length ? await db.timetableSlot.findMany({ where: { lecturerId: { in: lecIds } }, select: { id: true } }) : []; const lecBlocked = slotsOfLec.some((s) => !slotIds.includes(s.id));
  const lecProblems = lecBlocked ? ["demo lecturers still teach other classes"] : await busy(db, "user", lecIds, ["TimetableSlot"]);
  const goLecs = lecProblems.length ? [] : lecIds; if (lecProblems.length) rep.kept.push(`Demo lecturers kept: ${lecProblems.join("; ")}`);
  rep.rooms = goRooms.length; rep.lecturers = goLecs.length;
  if (!o.apply) return rep;
  await db.$transaction(async (tx) => {
    await tx.payment.deleteMany({ where: payWhere }); await tx.certificate.deleteMany({ where: certWhere });
    if (slotIds.length) await tx.timetableSlot.deleteMany({ where: { id: { in: slotIds } } });
    if (rep.groups === 1 && group) await tx.classGroup.delete({ where: { id: group.id } });
    if (goRooms.length) await tx.room.deleteMany({ where: { id: { in: goRooms } } });
    if (goLecs.length) await tx.user.deleteMany({ where: { id: { in: goLecs } } });
    await tx.applicant.deleteMany({ where: { id: { in: appIds } } });
  }, { timeout: 30000 });
  return { ...rep, applied: true };
}
