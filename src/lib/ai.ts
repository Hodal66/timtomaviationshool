import Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";
import { db } from "./db";

/**
 * One gateway for every AI feature. Off unless AI_ENABLED=1 and ANTHROPIC_API_KEY are set. Each feature has its own switch
 * (AI_FEATURES, comma list). Callers send no personal data: text is scrubbed here as a second line of defence, and only
 * token counts are logged (never the text). AI output is always a draft for a person; nothing here sends or saves anything.
 */
export type Feature = "advisor" | "enquiry_draft" | "exec_summary";
const ALL: Feature[] = ["advisor", "enquiry_draft", "exec_summary"];
export const AI_MODEL = process.env.AI_MODEL || "claude-opus-5-5";
const CAP = Number(process.env.AI_MONTHLY_TOKEN_CAP ?? 2_000_000) || 2_000_000;

export const aiConfigured = () => !!process.env.ANTHROPIC_API_KEY && process.env.AI_ENABLED === "1";
export function featureOn(f: Feature): boolean {
  if (!aiConfigured()) return false;
  const on = (process.env.AI_FEATURES ?? ALL.join(",")).split(",").map((x) => x.trim());
  return on.includes(f);
}

/** Removes things that identify a person: emails, phone numbers, long digit runs (IDs, accounts). */
export function scrub(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[number]")
    .replace(/\d{6,}/g, "[number]");
}
/** Same person, same actor key, without storing the address itself. */
export const actorKey = (kind: string, raw: string) => `${kind}:${createHash("sha256").update(`tas-ai|${raw}`).digest("hex").slice(0, 24)}`;

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ timeout: 45_000, maxRetries: 1 }));

export type Turn = { role: "user" | "assistant"; content: string };
export type AiResult = { ok: true; text: string } | { ok: false; error: string };

/** The shared limit lives in the database, so it holds across every server instance. */
async function overLimits(actor: string, perHour: number): Promise<string | null> {
  const since = new Date(Date.now() - 3600e3), month = new Date(); month.setUTCDate(1); month.setUTCHours(0, 0, 0, 0);
  const [recent, used] = await Promise.all([db.aiCall.count({ where: { actor, createdAt: { gte: since } } }),
    db.aiCall.aggregate({ _sum: { inputTokens: true, outputTokens: true }, where: { createdAt: { gte: month } } })]);
  if (recent >= perHour) return "You have asked a lot in a short time. Please try again in a little while.";
  if ((used._sum.inputTokens ?? 0) + (used._sum.outputTokens ?? 0) >= CAP) return "The assistant has reached its limit for this month.";
  return null;
}

export async function ask(o: { feature: Feature; actor: string; perHour: number; system: string; messages: Turn[]; maxTokens?: number; effort?: "low" | "medium" | "high" }): Promise<AiResult> {
  if (!featureOn(o.feature)) return { ok: false, error: "This assistant is not switched on." };
  const blocked = await overLimits(o.actor, o.perHour); if (blocked) return { ok: false, error: blocked };
  try {
    const r = await getClient().beta.messages.create({
      model: AI_MODEL, max_tokens: o.maxTokens ?? 1200,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: o.effort ?? "low" },
      system: [{ type: "text", text: o.system, cache_control: { type: "ephemeral" } }],
      messages: o.messages,
    });
    await db.aiCall.create({ data: { feature: o.feature, actor: o.actor, model: AI_MODEL, inputTokens: r.usage.input_tokens, outputTokens: r.usage.output_tokens, ok: r.stop_reason !== "refusal" } }).catch(() => undefined);
    if (r.stop_reason === "refusal") return { ok: false, error: "I can't help with that one. Please contact the admissions office." };
    const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
    return text ? { ok: true, text } : { ok: false, error: "No answer came back. Please try again." };
  } catch (e) {
    await db.aiCall.create({ data: { feature: o.feature, actor: o.actor, model: AI_MODEL, ok: false, error: (e instanceof Anthropic.APIError ? `HTTP ${e.status}` : "error").slice(0, 60) } }).catch(() => undefined);
    return { ok: false, error: "The assistant is busy right now. Please try again shortly." };
  }
}
