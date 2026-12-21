import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { db } from "@/lib/db";
import { ENQUIRY } from "@/lib/leads";
import { audit } from "@/lib/audit";
import { ask, actorKey, scrub } from "@/lib/ai";
import { ENQUIRY_SYSTEM } from "@/lib/ai-prompts";
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { "cache-control": "private, no-store" } });

/** AI-03: a draft reply for staff to edit. The enquirer's name, phone and email are not sent; only the scrubbed message and the course name. */
export async function POST(req: Request) {
  const s = await getSession(); if (!s || !can.enquiries(s.role)) return json({ error: "Not allowed." }, 403);
  const b = await req.json().catch(() => null); const id = typeof b?.id === "string" ? b.id : "";
  const lead = await db.lead.findFirst({ where: { id, ...ENQUIRY }, select: { id: true, message: true, source: true, programmeId: true } });
  if (!lead) return json({ error: "Enquiry not found." }, 404);
  const prog = lead.programmeId ? await db.programme.findUnique({ where: { id: lead.programmeId }, select: { name: true } }) : null;
  const text = `Channel: ${lead.source}\nProgramme asked about: ${prog?.name ?? "general question"}\nEnquiry:\n${scrub((lead.message ?? "").slice(0, 1000)) || "(no message)"}`;
  const r = await ask({ feature: "enquiry_draft", actor: actorKey("user", s.uid), perHour: 60, system: ENQUIRY_SYSTEM, messages: [{ role: "user", content: text }], maxTokens: 600 });
  if (!r.ok) return json({ error: r.error }, 429);
  await audit({ uid: s.uid, name: s.name, role: s.role }, "ai.enquiry_draft", "Lead", lead.id, "AI reply draft created (not sent)");
  return json({ draft: r.text });
}
