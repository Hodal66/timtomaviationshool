import { db } from "@/lib/db";
import { getApplicantEmail } from "@/lib/otp";
import { limited, clientIp } from "@/lib/ratelimit";
import { CATEGORIES, LOCKED, hasConsent, setConsent } from "@/lib/notify";
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { "cache-control": "private, no-store" } });
const CHANNELS = ["IN_APP", "EMAIL", "WHATSAPP"] as const;
/** NTF-02, 11, 12: the signed-in student's inbox, preferences and consent. Only their own records. */
export async function GET() {
  const email = await getApplicantEmail(); if (!email) return json({ error: "Sign in again." }, 401);
  const ids = (await db.applicant.findMany({ where: { email }, select: { id: true } })).map((a) => a.id); if (!ids.length) return json({ items: [], unread: 0, prefs: {}, locked: LOCKED, consent: { WHATSAPP: true } });
  const [items, unread, prefs] = await Promise.all([db.notification.findMany({ where: { applicantId: { in: ids }, channel: "IN_APP" }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, subject: true, body: true, createdAt: true, readAt: true, category: true } }), db.notification.count({ where: { applicantId: { in: ids }, channel: "IN_APP", readAt: null } }), db.notificationPref.findMany({ where: { applicantId: ids[0] } })]);
  const grid: Record<string, Record<string, boolean>> = Object.fromEntries(CATEGORIES.map((c) => [c, Object.fromEntries(CHANNELS.map((ch) => [ch, LOCKED.includes(c) ? true : (prefs.find((p) => p.category === c && p.channel === ch)?.enabled ?? true)]))]));
  return json({ items: items.map((i) => ({ id: i.id, subject: i.subject ?? "", body: i.body, at: i.createdAt.toISOString(), read: !!i.readAt, category: i.category })), unread, prefs: grid, locked: LOCKED, consent: { WHATSAPP: await hasConsent(ids[0], "WHATSAPP") } });
}
export async function POST(req: Request) {
  const email = await getApplicantEmail(); if (!email) return json({ error: "Sign in again." }, 401); if (limited(`notif:${email}:${clientIp(req.headers)}`, 60, 60e3)) return json({ error: "Too many requests. Wait a minute." }, 429);
  const b = await req.json().catch(() => null); const act = String(b?.action ?? ""); const ids = (await db.applicant.findMany({ where: { email }, select: { id: true } })).map((a) => a.id); if (!ids.length) return json({ error: "Nothing to update." }, 400);
  if (act === "read") { await db.notification.updateMany({ where: { applicantId: { in: ids }, channel: "IN_APP", readAt: null, ...(b.id ? { id: String(b.id) } : {}) }, data: { readAt: new Date() } }); return json({ ok: true }); }
  if (act === "pref") { const category = String(b.category), channel = String(b.channel); if (!(CATEGORIES as readonly string[]).includes(category) || !(CHANNELS as readonly string[]).includes(channel)) return json({ error: "Unknown setting." }, 400); if (LOCKED.includes(category)) return json({ error: "These notices cannot be turned off: they are about your admission, payments, attendance or exams." }, 400);
    for (const id of ids) await db.notificationPref.upsert({ where: { applicantId_category_channel: { applicantId: id, category, channel: channel as never } }, update: { enabled: !!b.enabled }, create: { applicantId: id, category, channel: channel as never, enabled: !!b.enabled } }); return json({ ok: true }); }
  if (act === "consent") { if (String(b.channel) !== "WHATSAPP") return json({ error: "Unknown channel." }, 400); for (const id of ids) await setConsent(id, "WHATSAPP", !!b.granted, "Student portal"); return json({ ok: true }); }
  return json({ error: "Unknown action." }, 400);
}
