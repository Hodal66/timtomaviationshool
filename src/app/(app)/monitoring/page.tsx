import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { getT } from "@/lib/i18n/server";
import { health } from "@/lib/monitoring";
export const dynamic = "force-dynamic";

const NOT_YET = ["Branch connectivity and bandwidth (MON-03)", "Offline sync status (MON-04)", "End-to-end synthetic tests every 15 minutes (MON-07)", "SMS and WhatsApp alerts to IT (MON-08: only email is sent)", "Monthly health report to management (MON-09)"];
/** MON-01/02/05/06: is the system up, did the daily job run, are messages getting through, and do payments and invoices agree. */
export default async function Monitoring() {
  const me = await getSession(); if (!me || !can.monitoring(me.role)) redirect("/dashboard"); const { t } = await getT(); const h = await health();
  if (!h.db.ok || !h.daily || !h.whatsapp) return (<><div className="top"><h1>{t("Monitoring")}</h1></div><p className="panel err" role="alert" id="mon-down">{t("The database is not answering.")}</p></>);
  const pill = (ok: boolean, yes: string, no: string) => <span className={`pill ${ok ? "ok" : "bad"}`}>{t(ok ? yes : no)}</span>;
  const I = h.integrations; const ch = Object.entries(h.delivery);
  return (<><div className="top"><div><h1>{t("Monitoring")}</h1><p>{t("How the system is doing right now. Read only. An uptime monitor can call /api/ready with the CRON_SECRET.")}</p></div></div>
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", marginBottom: 16 }}>
      <div className="panel" id="mon-db"><h2>{t("Database")}</h2><p>{pill(true, "Answering", "Down")} <span id="mon-db-ms">{h.db.ms} ms</span></p></div>
      <div className="panel" id="mon-daily"><h2>{t("Daily job")}</h2><p>{h.daily.neverRun ? <span className="pill warn">{t("Has not run yet")}</span> : pill(!h.daily.stale && !!h.daily.last?.ok, "Healthy", h.daily.stale ? "Stale" : "Last run failed")}</p>
        {h.daily.last && <p style={{ margin: 0 }}><small>{t("Last run")}: {h.daily.last.at.slice(0, 16).replace("T", " ")} UTC · {h.daily.lastSuccessHoursAgo ?? "?"} {t("hours since last success")}</small></p>}{h.daily.last?.error && <p className="err" style={{ margin: 0 }}><small>{h.daily.last.error}</small></p>}</div>
      <div className="panel" id="mon-int"><h2>{t("Connections")}</h2><p style={{ margin: 0, display: "grid", gap: 4 }}><span>{t("Email")}: {pill(I.email, "Set up", "Not set up")}</span><span>{t("Cloudinary")}: {pill(I.cloudinary, "Set up", "Not set up")}</span><span>Google Meet: {pill(I.googleMeet, "Set up", "Not set up")}</span><span>{t("Scheduled-job secret")}: {pill(I.cronSecret, "Set up", "Not set up")}</span></p></div>
    </div>
    <div className="panel tbl" style={{ marginBottom: 16 }} id="mon-delivery"><h2>{t("Message delivery, last 24 hours")}</h2><table><thead><tr><th>{t("Channel")}</th><th>{t("Sent")}</th><th>{t("Waiting")}</th><th>{t("Failed")}</th><th>{t("Skipped")}</th></tr></thead><tbody>
      {ch.length === 0 && <tr><td colSpan={5}>{t("No messages in the last 24 hours.")}</td></tr>}{ch.map(([c, o]) => <tr key={c} data-channel={c}><td>{c === "IN_APP" ? t("In the app") : c === "EMAIL" ? t("Email") : "WhatsApp"}</td><td>{o.sent}</td><td>{o.queued}</td><td>{o.failed}</td><td>{o.skipped}</td></tr>)}</tbody></table>
      <p style={{ margin: "8px 0 0" }}><small>{t("Failed emails still being retried")}: <b id="mon-failed">{h.failedEmails}</b> · {t("WhatsApp waiting for staff")}: <b id="mon-wa">{h.whatsapp.queued}</b>{h.whatsapp.queued > 0 && ` (${t("oldest")} ${h.whatsapp.oldestHours} ${t("hours")})`}</small></p></div>
    <div className="panel tbl" style={{ marginBottom: 16 }} id="mon-checks"><h2>{t("Data checks")}</h2><table><thead><tr><th>{t("Check")}</th><th>{t("Found")}</th><th>{t("Examples (record ids)")}</th></tr></thead><tbody>
      {h.checks.map((c) => <tr key={c.code} data-check={c.code}><td style={{ whiteSpace: "normal" }}>{t(c.label)}</td><td><span className={`pill ${c.count ? "bad" : "ok"}`}>{c.count}</span></td><td><small>{c.sample.join(", ")}</small></td></tr>)}</tbody></table></div>
    <div className="panel tbl" style={{ marginBottom: 16 }} id="mon-runs"><h2>{t("Recent daily runs")}</h2><table><thead><tr><th>{t("When (UTC)")}</th><th>{t("Result")}</th><th>{t("Details")}</th></tr></thead><tbody>
      {h.daily.recent.length === 0 && <tr><td colSpan={3}>{t("No runs yet.")}</td></tr>}{h.daily.recent.map((r) => <tr key={r.at}><td>{r.at.slice(0, 16).replace("T", " ")}</td><td>{pill(r.ok, "OK", "Failed")}</td><td style={{ whiteSpace: "normal" }}><small>{r.error ?? ""}</small></td></tr>)}</tbody></table></div>
    <div className="panel" id="mon-notyet"><h2>{t("Not monitored yet")}</h2><ul style={{ margin: 0 }}>{NOT_YET.map((x) => <li key={x}>{t(x)}</li>)}</ul></div></>);
}
