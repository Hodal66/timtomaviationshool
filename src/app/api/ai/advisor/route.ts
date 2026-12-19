import { ask, actorKey, scrub, type Turn } from "@/lib/ai";
import { advisorSystem } from "@/lib/ai-prompts";
import { clientIp } from "@/lib/ratelimit";
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { "cache-control": "private, no-store" } });

/** AI-02: the public course advisor. No sign-in, no personal data, grounded in the published catalogue. */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > 16_000) return json({ error: "Too long." }, 413);
  const b = await req.json().catch(() => null);
  const raw: unknown[] = Array.isArray(b?.messages) ? b.messages.slice(-8) : [];
  const turns: Turn[] = raw.flatMap((m) => {
    const x = m as { role?: unknown; content?: unknown };
    return (x.role === "user" || x.role === "assistant") && typeof x.content === "string" && x.content.trim() ? [{ role: x.role as Turn["role"], content: scrub(x.content.trim().slice(0, 600)) }] : [];
  });
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (turns.length === 0 || turns[turns.length - 1].role !== "user") return json({ error: "Ask a question first." }, 400);
  const r = await ask({ feature: "advisor", actor: actorKey("ip", clientIp(req.headers)), perHour: 25, system: await advisorSystem(), messages: turns, maxTokens: 700 });
  return r.ok ? json({ reply: r.text }) : json({ error: r.error }, 429);
}
