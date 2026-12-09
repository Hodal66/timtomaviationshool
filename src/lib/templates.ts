import { db } from "./db";
import { SITE } from "./site";

/** Placeholders written as {{name}}. Only the ones listed for a template may be used, so a typo can never reach a student. */
export const BASE_VARS = ["name", "fullName", "reference", "programme", "branch", "intake", "schedule", "link", "school", "signature"] as const;
export type Kind = "MESSAGE" | "LETTER";
export type Def = { key: string; label: string; kind: Kind; subject?: string; body: string; vars: string[]; note?: string };
const B = [...BASE_VARS];

import { VAR_HELP } from "./templates-client";
export { VAR_HELP };
const status = (key: string, subject: string, line: string): Def => ({ key: `status_${key}`, label: `Status: ${subject}`, kind: "MESSAGE", subject: `${subject} ({{reference}})`, body: `Hello {{name}},\n\n${line}\n{{link}}{{signature}}`, vars: B });
/** The built-in texts. A test checks these still match what the code sends, so what staff see here is what students get. */
export const DEFAULTS: Def[] = [
  { key: "submitted", label: "Application received", kind: "MESSAGE", subject: "We received your application {{reference}}", vars: B,
    body: "Hello {{name}},\n\nThank you for applying to {{programme}}. Your reference is {{reference}}.\nPlacement requested: {{branch}}, {{schedule}} schedule, {{intake}} intake.\n\nFollow your application, upload documents and see payment details here:\n{{link}}{{signature}}" },
  { key: "doc_missing", label: "A document is needed again", kind: "MESSAGE", subject: "Please send your {{kind}} ({{reference}})", vars: [...B, "kind"],
    body: "Hello {{name}},\n\nWe could not accept your \"{{kind}}\" for {{programme}}. Please upload a clear copy here:\n{{link}}{{signature}}" },
  { key: "invoice", label: "New invoice", kind: "MESSAGE", subject: "Invoice {{invoiceRef}}: {{amount}}", vars: [...B, "invoiceRef", "description", "amount"],
    body: "Hello {{name}},\n\nInvoice {{invoiceRef}}: {{description}}, {{amount}}.\nPlease pay using the reference {{invoiceRef}}. We confirm the payment before your status changes.\n{{link}}{{signature}}" },
  { key: "paid", label: "Payment received", kind: "MESSAGE", subject: "Payment received ({{invoiceRef}})", vars: [...B, "invoiceRef"], body: "Hello {{name}},\n\nWe have confirmed your payment {{invoiceRef}}. Thank you.\n{{link}}{{signature}}" },
  status("documents_verified", "Your documents are verified", "Your documents are verified. Pay any invoice shown on your tracking page using its reference."),
  status("registration_paid", "Registration payment confirmed", "Your registration payment is confirmed. Admissions will now make a decision."),
  status("admitted", "You have been admitted", "Congratulations, you have been admitted to {{programme}}. Admissions will confirm your class group."),
  status("enrolled", "You are enrolled", "You are now enrolled in {{programme}}, starting {{intake}}. Welcome to {{school}}."),
  status("rejected", "Update on your application", "Your application for {{programme}} was not admitted. Please contact admissions for guidance."),
  { key: "placement", label: "Placement changed", kind: "MESSAGE", subject: "Your placement was updated ({{reference}})", vars: B, body: "Hello {{name}},\n\nYour placement for {{programme}} is now {{branch}}, {{schedule}} schedule, {{intake}} intake.\n{{link}}{{signature}}" },
  { key: "intro", label: "Admission letter: opening", kind: "LETTER", vars: ["fullName", "programme", "branch", "intake", "school", "reference"], note: "First paragraph, after “Dear …”.", body: "We are pleased to inform you that you have been admitted to {{school}} for the programme below. Congratulations on this achievement." },
  { key: "validity", label: "Admission letter: conditions", kind: "LETTER", vars: ["fullName", "programme", "branch", "intake", "school", "reference"], note: "Paragraph after the programme details.", body: "This admission is offered on the basis of the documents you submitted, which have been verified, and of your registration payment. It remains valid for the intake named above. If you cannot start in that intake, contact Admissions before the start date so that your place can be moved." },
  { key: "closing", label: "Admission letter: closing", kind: "LETTER", vars: ["fullName", "programme", "branch", "intake", "school", "reference"], note: "Last paragraph before the signature.", body: "Your first-day instructions and welcome pack are on the next page. We look forward to welcoming you." },
];
export const defOf = (kind: Kind, key: string) => DEFAULTS.find((d) => d.kind === kind && d.key === key);
export const SAMPLE: Record<string, string> = { name: "Aline", fullName: "Aline Uwase", reference: "TAS-2611-ABCDE", programme: "Personnel Licensing", branch: "Kigali", intake: "January 2027", schedule: "weekday", link: `${SITE.url}/track?ref=TAS-2611-ABCDE`, school: SITE.name, signature: `\n\n${SITE.name}\n${SITE.phoneDisplay} · ${SITE.address}`, invoiceRef: "INV-TAS-2611-ABCDE", description: "Registration fee", amount: "RWF 50,000", kind: "National ID" };

import { placeholders, render } from "./templates-client";
export { placeholders, render };
/** An error message for a draft that cannot be saved, or null. */
export function validate(def: Def, subject: string | null | undefined, body: string): string | null {
  const b = (body ?? "").trim(); if (b.length < 20) return "The message is too short."; if (b.length > 4000) return "The message is too long (4000 characters at most).";
  if (def.kind === "MESSAGE") { const s = (subject ?? "").trim(); if (s.length < 3) return "Write a subject."; if (s.length > 150) return "The subject is too long (150 characters at most)."; if (/[\r\n]/.test(s)) return "The subject must be one line."; }
  const bad = placeholders(`${subject ?? ""}\n${b}`).filter((p) => !def.vars.includes(p)); if (bad.length) return `Unknown placeholder${bad.length > 1 ? "s" : ""}: ${bad.map((x) => `{{${x}}}`).join(", ")}. Use only the ones listed.`;
  if (/<\s*\/?\s*(script|iframe|object|embed)/i.test(b)) return "Messages are plain text. Remove the HTML."; return null;
}

export type Row = { id: string; kind: string; key: string; subject: string | null; body: string; liveSubject: string | null; liveBody: string | null; version: number; publishedAt: Date | null; updatedAt: Date; updatedBy: string | null };
export const listTemplates = (): Promise<Row[]> => db.template.findMany();
/** The published override for one template, or null to use the built-in text. */
export async function livetext(kind: Kind, key: string): Promise<{ subject: string | null; body: string } | null> {
  const r = await db.template.findUnique({ where: { kind_key: { kind, key } } }); return r?.liveBody ? { subject: r.liveSubject, body: r.liveBody } : null;
}
export async function saveDraft(kind: Kind, key: string, subject: string | null, body: string, by: string): Promise<string | null> {
  const def = defOf(kind, key); if (!def) return "Unknown template."; const err = validate(def, subject, body); if (err) return err; const s = def.kind === "MESSAGE" ? (subject ?? "").trim() : null;
  await db.template.upsert({ where: { kind_key: { kind, key } }, update: { subject: s, body: body.trim(), updatedBy: by }, create: { kind, key, subject: s, body: body.trim(), updatedBy: by } }); return null;
}
export async function publish(kind: Kind, key: string, by: string): Promise<string | null> {
  const r = await db.template.findUnique({ where: { kind_key: { kind, key } } }); if (!r) return "Save a draft first."; const def = defOf(kind, key); if (!def) return "Unknown template."; const err = validate(def, r.subject, r.body); if (err) return err;
  await db.template.update({ where: { id: r.id }, data: { liveSubject: r.subject, liveBody: r.body, version: { increment: 1 }, publishedAt: new Date(), publishedBy: by } }); return null;
}
/** Back to the built-in text: the draft and the live text are both removed. */
export async function resetTemplate(kind: Kind, key: string): Promise<string | null> {
  if (!defOf(kind, key)) return "Unknown template."; await db.template.deleteMany({ where: { kind, key } }); return null;
}
/** The live letter paragraphs, with placeholders filled. */
export async function letterText(vars: Record<string, string>) {
  const rows = await db.template.findMany({ where: { kind: "LETTER", liveBody: { not: null } } }); const o: Partial<Record<"intro" | "validity" | "closing", string>> = {};
  for (const r of rows) if (r.key === "intro" || r.key === "validity" || r.key === "closing") o[r.key] = render(r.liveBody!, vars); return o;
}
export const letterVars = (d: { fullName: string; programme: string; branch: string; intake: string; reference: string }) => ({ fullName: d.fullName, programme: d.programme, branch: d.branch, intake: d.intake, school: SITE.name, reference: d.reference });
