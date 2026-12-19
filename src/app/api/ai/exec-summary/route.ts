import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { audit } from "@/lib/audit";
import { ask, actorKey } from "@/lib/ai";
import { SUMMARY_SYSTEM } from "@/lib/ai-prompts";
import { summaryFacts } from "@/lib/ai-data";
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { "cache-control": "private, no-store" } });

/** AI-04: a written summary of the Executive figures. Only aggregate counts leave the system. */
export async function POST() {
  const s = await getSession(); if (!s || !can.reports(s.role)) return json({ error: "Not allowed." }, 403);
  const facts = await summaryFacts(s);
  const r = await ask({ feature: "exec_summary", actor: actorKey("user", s.uid), perHour: 20, system: SUMMARY_SYSTEM, messages: [{ role: "user", content: JSON.stringify(facts) }], maxTokens: 700, effort: "medium" });
  if (!r.ok) return json({ error: r.error }, 429);
  await audit({ uid: s.uid, name: s.name, role: s.role }, "ai.exec_summary", "Report", null, "AI summary of the Executive figures created");
  return json({ summary: r.text, facts });
}
