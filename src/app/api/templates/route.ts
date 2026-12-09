import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { audit } from "@/lib/audit";
import { limited } from "@/lib/ratelimit";
import { emailConfigured, sendEmail } from "@/lib/notify";
import { defOf, saveDraft, publish, resetTemplate, render, SAMPLE, type Kind } from "@/lib/templates";
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { "cache-control": "private, no-store" } });
/** SYS-04: save a draft, publish it, go back to the built-in text, or send a test to the signed-in person's own email. */
export async function POST(req: Request) {
  const s = await getSession(); if (!s || !can.templates(s.role)) return json({ error: "Not allowed." }, 403);
  const b = await req.json().catch(() => null); const kind = b?.kind as Kind, key = String(b?.key ?? ""); const def = (kind === "MESSAGE" || kind === "LETTER") ? defOf(kind, key) : undefined; if (!def) return json({ error: "Unknown template." }, 400);
  const who = { uid: s.uid, name: s.name, role: s.role }; const act = String(b.action); const ref = `${kind}:${key}`;
  if (act === "save") { const e = await saveDraft(kind, key, b.subject ?? null, String(b.body ?? ""), s.name); if (e) return json({ error: e }, 400); await audit(who, "template.save", "Template", ref, `Draft saved: ${def.label}`); return json({ ok: true }); }
  if (act === "publish") { if (typeof b.body === "string") { const e0 = await saveDraft(kind, key, b.subject ?? null, b.body, s.name); if (e0) return json({ error: e0 }, 400); } const e = await publish(kind, key, s.name); if (e) return json({ error: e }, 400); await audit(who, "template.publish", "Template", ref, `Published: ${def.label}`); return json({ ok: true }); }
  if (act === "reset") { const e = await resetTemplate(kind, key); if (e) return json({ error: e }, 400); await audit(who, "template.reset", "Template", ref, `Back to built-in text: ${def.label}`); return json({ ok: true }); }
  if (act === "test") {
    if (kind !== "MESSAGE") return json({ error: "Use the PDF preview for the letter." }, 400); if (!emailConfigured()) return json({ error: "Email is not set up yet, so a test cannot be sent. Use the preview." }, 400);
    if (limited(`tpltest:${s.uid}`, 5, 10 * 60e3)) return json({ error: "Too many test emails. Wait a few minutes." }, 429);
    const u = await db.user.findUnique({ where: { id: s.uid }, select: { email: true } }); if (!u?.email || u.email.endsWith(".local") || u.email.endsWith(".invalid")) return json({ error: "Your account has no real email address to send to." }, 400);
    const subject = String(b.subject ?? def.subject), body = String(b.body ?? def.body); try { await sendEmail(u.email, `[TEST] ${render(subject, SAMPLE)}`.slice(0, 200), render(body, SAMPLE)); } catch { return json({ error: "The test email could not be sent. Check the email settings." }, 502 as never); }
    return json({ ok: true, to: u.email.replace(/^(.).*(@.*)$/, "$1***$2") });
  }
  return json({ error: "Unknown action." }, 400);
}
