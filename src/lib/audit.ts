import { db } from "./db";

export type Who = { uid?: string; name: string; role?: string } | string;
/** Keys that must never be written to the log, at any depth. */
const SECRET = /pass(word)?|secret|token|hash|account(number)?|bank|iban|cvv|otp|code$/i;
export function redact(v: unknown, depth = 0): unknown {
  if (v === null || typeof v !== "object") return typeof v === "string" ? v.slice(0, 300) : v; if (depth > 4) return "[deep]";
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => redact(x, depth + 1));
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).slice(0, 30).map(([k, x]) => [k, SECRET.test(k) ? "[hidden]" : redact(x, depth + 1)]));
}
/** Writes one line to the audit log. Best effort: a failed log write must never break the action that caused it. */
export async function audit(who: Who, action: string, entity: string, entityId: string | null | undefined, summary: string, detail?: unknown) {
  const w = typeof who === "string" ? { name: who } : who;
  try { await db.auditLog.create({ data: { actorId: w.uid ?? null, actorName: (w.name || "System").slice(0, 120), actorRole: w.role ?? null, action, entity, entityId: entityId ?? null, summary: summary.slice(0, 500), detail: detail === undefined ? undefined : (redact(detail) as never) } }); } catch { /* best effort */ }
}
type Spec<A extends unknown[], R> = { action: string; entity: string; who: (a: A) => Who; id: (a: A, r: R) => string | undefined; summary: (a: A, r: R) => string; detail?: (a: A, r: R) => unknown };
/**
 * Wraps an action so a successful call is written to the audit log. In this code base a failure is a returned message (a string),
 * so a result that is not a string means it worked. Refusals are not logged. The wrapped function behaves exactly as before.
 */
export function withAudit<A extends unknown[], R>(fn: (...a: A) => Promise<R>, s: Spec<A, R>): (...a: A) => Promise<R> {
  return async (...a: A) => { const r = await fn(...a); if (typeof r !== "string") await audit(s.who(a), s.action, s.entity, s.id(a, r), s.summary(a, r), s.detail?.(a, r)); return r; };
}
export type AuditFilter = { q?: string; entity?: string; actor?: string; from?: string; to?: string; take?: number };
export async function listAudit(f: AuditFilter = {}) {
  const d = (v?: string, end = false) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + (end ? "T23:59:59Z" : "T00:00:00Z")) : undefined);
  return db.auditLog.findMany({ where: { ...(f.entity ? { entity: f.entity } : {}), ...(f.actor ? { actorName: { contains: f.actor, mode: "insensitive" } } : {}), ...(f.q ? { OR: [{ summary: { contains: f.q, mode: "insensitive" } }, { entityId: { contains: f.q } }, { action: { contains: f.q, mode: "insensitive" } }] } : {}), ...(d(f.from) || d(f.to, true) ? { at: { gte: d(f.from), lte: d(f.to, true) } } : {}) }, orderBy: { at: "desc" }, take: Math.min(f.take ?? 500, 2000) });
}
