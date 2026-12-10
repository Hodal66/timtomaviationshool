import { health } from "@/lib/monitoring";
export const dynamic = "force-dynamic";
/** MON-01/02: readiness for an uptime monitor. Needs "Authorization: Bearer $CRON_SECRET". 200 when the database answers and the daily job is not stale, otherwise 503. No personal data is returned. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET; if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Forbidden", { status: 403 });
  const h = await health().catch(() => null); if (!h) return Response.json({ ok: false }, { status: 503, headers: { "cache-control": "no-store" } });
  if (!h.daily || !h.whatsapp) return Response.json({ ok: false, dbMs: h.db.ms, at: h.at }, { status: 503, headers: { "cache-control": "no-store" } });
  const body = { ok: h.ok, dbMs: h.db.ms, dailyStale: h.daily.stale, dailyNeverRun: h.daily.neverRun, lastSuccessHoursAgo: h.daily.lastSuccessHoursAgo, failedEmails: h.failedEmails, whatsappQueued: h.whatsapp.queued, dataProblems: h.problems, at: h.at };
  return Response.json(body, { status: h.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
