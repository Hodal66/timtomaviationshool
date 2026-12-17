import { db } from "@/lib/db";
import { can } from "@/lib/perm";
import { Icon } from "@/components/dash/icons";
import { label } from "@/lib/format";
import { ENQUIRY } from "@/lib/leads";
import { emailConfigured } from "@/lib/notify";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { bw, viaApplicant, viaHolder, branchScope, mayUseApplicant } from "@/lib/scope";
export const dynamic = "force-dynamic";

/** Staff home. Every number links to the screen where the work is done, and comes from the same tables the website writes to. */
export default async function Dashboard() {
  const since = new Date(Date.now() - 864e5); const { t } = await getT(); const me = await getSession(); const b = await branchScope(me); const role = me!.role;
  const [byStatus, last14] = await Promise.all([db.applicant.groupBy({ by: ["status"], where: bw(b), _count: true }), db.applicant.findMany({ where: { createdAt: { gte: new Date(Date.now() - 14 * 864e5) }, ...bw(b) }, select: { createdAt: true } })]);
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10); return { d, n: last14.filter((x) => x.createdAt.toISOString().slice(0, 10) === d).length }; }); const max = Math.max(1, ...days.map((x) => x.n)); const total = byStatus.reduce((n, x) => n + x._count, 0) || 1;
  const [newApps, toVerify, unpaid, enquiries, admitted, today, recent, recentEnq, courses, waQueue] = await Promise.all([
    db.applicant.count({ where: { status: "SUBMITTED", ...bw(b) } }),
    db.applicant.count({ where: { status: "SUBMITTED", documents: { some: { status: "RECEIVED" } }, ...bw(b) } }),
    db.invoice.aggregate({ where: { status: "PENDING", ...viaApplicant(b) }, _count: true, _sum: { amountMinor: true } }),
    db.lead.count({ where: { status: "NEW", ...ENQUIRY } }),
    db.applicant.count({ where: { status: "ADMITTED", ...bw(b) } }),
    db.applicant.count({ where: { createdAt: { gte: since }, ...bw(b) } }),
    db.applicant.findMany({ where: bw(b), orderBy: { createdAt: "desc" }, take: 8, include: { programme: true, branch: true, intake: true } }),
    db.lead.findMany({ where: ENQUIRY, orderBy: { createdAt: "desc" }, take: 5 }),
    db.programme.count({ where: { status: "PUBLISHED" } }),
    db.notification.count({ where: { channel: "WHATSAPP", status: "QUEUED", ...viaApplicant(b) } }),
  ]);
  const K = (href: string, title: string, v: string | number, sub: string) => <a href={href} className="kpi" style={{ textDecoration: "none", color: "inherit" }}><span>{t(title)}</span><b>{v}</b><small style={{ color: "var(--muted)" }}>{sub}</small></a>;
  return (<><div className="hero"><h1>{t("Welcome back, {name}", { name: (me?.name ?? "").split(" ")[0] })}</h1><p>{t("What needs attention. Everything here is live from the website and the admissions, finance and course records.")}</p></div>
    <nav className="qa" aria-label={t("Quick actions")}>
      {can.viewApplicants(role) && <a href="/admissions"><Icon n="users" size={18} />{t("Admissions")}</a>}
      {can.enquiries(role) && <a href="/enquiries"><Icon n="mail" size={18} />{t("Enquiries")}</a>}
      {can.viewApplicants(role) && <a href="/payments"><Icon n="card" size={18} />{t("Payments")}</a>}
      {can.editContent(role) && <a href="/admin/courses"><Icon n="book" size={18} />{t("Courses")}</a>}
      <a href="/" target="_blank" rel="noopener"><Icon n="eye" size={18} />{t("View the website")}</a>
    </nav>
    <div className="kpis">
      {K("/admissions", "New applications", newApps, `${today} in the last 24 hours`)}
      {K("/admissions", "Documents to verify", toVerify, "Received, not yet verified")}
      {K("/payments", "Unpaid invoices", unpaid._count, `RWF ${(unpaid._sum.amountMinor ?? 0).toLocaleString("en-US")} outstanding`)}
      {K("/enquiries", "New enquiries", enquiries, "Waiting for a reply")}
      {K("/admissions", "Admitted, not enrolled", admitted, "Ready to place in a class")}
      {K("/messages", "WhatsApp to send", waQueue, emailConfigured() ? "Email is sending automatically" : "Email not configured yet")}
      {K("/admin/courses", "Published courses", courses, "Open for registration all year")}
    </div>
    <div className="grid2" style={{ marginBottom: 16 }}>
      <div className="panel"><h2>{t("Applications, last 14 days")}</h2><div role="img" aria-label={t("Applications per day")} style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 140 }}>{days.map((x) => <div key={x.d} title={`${x.d}: ${x.n}`} style={{ flex: 1, display: "grid", gap: 4, alignItems: "end", height: "100%" }}><div style={{ height: `${Math.max(4, (x.n / max) * 100)}%`, background: x.n ? "var(--grad)" : "var(--line)", borderRadius: 6 }} /><small style={{ textAlign: "center", color: "var(--muted)", fontSize: 10 }}>{x.d.slice(8)}</small></div>)}</div></div>
      <div className="panel"><h2>{t("Pipeline")}</h2><div style={{ display: "grid", gap: 8 }}>{byStatus.map((x) => <div key={x.status}><div style={{ display: "flex", justifyContent: "space-between" }}><span>{label(x.status)}</span><b>{x._count}</b></div><div style={{ height: 8, borderRadius: 8, background: "var(--line)", overflow: "hidden" }}><div style={{ width: `${(x._count / total) * 100}%`, height: "100%", background: "var(--grad)" }} /></div></div>)}{byStatus.length === 0 && <p className="empty">{t("No applications yet.")}</p>}</div></div></div>
    <div className="panel tbl" style={{ marginBottom: 16 }}><h2>{t("Latest applications")}</h2><table><thead><tr><th>Received</th><th>Applicant</th><th>Programme</th><th>Placement</th><th>Status</th></tr></thead><tbody>
      {recent.length === 0 && <tr><td colSpan={5}>No applications yet.</td></tr>}
      {recent.map((a) => <tr key={a.id}><td>{a.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td><td><a href={`/admissions/${a.id}`}>{a.fullName}</a></td><td>{a.programme.name}</td><td>{a.branch.name} · {a.session === "WEEKDAY" ? "Weekday" : "Weekend"} · {a.intake.label}</td><td><span className="pill">{label(a.status)}</span></td></tr>)}
    </tbody></table></div>
    <div className="panel tbl"><h2>{t("Latest enquiries")}</h2><table><tbody>
      {recentEnq.length === 0 && <tr><td>No enquiries yet.</td></tr>}
      {recentEnq.map((l) => <tr key={l.id}><td>{l.createdAt.toISOString().slice(0, 10)}</td><td>{l.name}</td><td>{l.phone ?? l.email}</td><td style={{ whiteSpace: "normal" }}>{l.message ?? "-"}</td><td><span className={`pill ${l.status === "NEW" ? "warn" : "ok"}`}>{label(l.status)}</span></td></tr>)}
    </tbody></table></div></>);
}
