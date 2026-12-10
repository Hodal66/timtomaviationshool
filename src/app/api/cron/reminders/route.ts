import { runDaily } from "@/lib/monitoring";
export const maxDuration = 60;
/** The daily job (see vercel.json): reminders, bin purge, email retries, housekeeping and data-flow checks, all logged. Vercel sends "Authorization: Bearer $CRON_SECRET"; without a configured secret the job refuses to run. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET; if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Forbidden", { status: 403 });
  const r = await runDaily(); const g = (n: string) => r.steps.find((s) => s.name === n)?.result;
  return Response.json({ ok: r.ok, reminded: g("reminders"), purgedResources: g("resources_bin"), emailRetries: g("email_retries"), housekeeping: g("housekeeping"), problems: r.problems.map((p) => ({ code: p.code, count: p.count })), failed: r.steps.filter((s) => !s.ok).map((s) => s.name) }, { status: r.ok ? 200 : 500 });
}
