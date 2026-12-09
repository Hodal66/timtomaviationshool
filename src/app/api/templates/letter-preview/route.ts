import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { buildAdmissionLetter } from "@/lib/letter";
import { db } from "@/lib/db";
import { render, SAMPLE, defOf } from "@/lib/templates";
/** SYS-04: the admission letter with sample data. ?draft=1 uses the saved drafts instead of the live text. Makes no real record. */
export async function GET(req: Request) {
  const s = await getSession(); if (!s || !can.templates(s.role)) return new Response("Forbidden", { status: 403 });
  const draft = new URL(req.url).searchParams.get("draft") === "1"; const rows = await db.template.findMany({ where: { kind: "LETTER" } }); const text: Record<string, string> = {};
  for (const k of ["intro", "validity", "closing"] as const) { const r = rows.find((x) => x.key === k); const t = draft ? (r?.body) : (r?.liveBody); text[k] = render(t ?? defOf("LETTER", k)!.body, SAMPLE); }
  const pdf = await buildAdmissionLetter({ reference: SAMPLE.reference, fullName: SAMPLE.fullName, programme: SAMPLE.programme, qualification: "Local certificate", branch: SAMPLE.branch, intake: SAMPLE.intake, startsOn: new Date("2027-01-11"), session: "Weekday (Monday to Friday)", admittedAt: new Date(), feeRwf: 300000, requirements: ["National ID or passport", "Passport-size photo"] }, text);
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="letter-preview.pdf"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
