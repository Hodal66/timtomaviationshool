import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { getT } from "@/lib/i18n/server";
import { label } from "@/lib/format";
import { BRANCH_BOUND } from "@/lib/scope";
export const dynamic = "force-dynamic";

const ROLES = ["ADMIN", "ACADEMIC", "ADMISSIONS", "FINANCE", "BRANCH_MANAGER", "MARKETING", "LECTURER"] as const;
const CAPS: [keyof typeof can, string][] = [["editContent", "Edit course content"], ["approve", "Approve content, certificates and appeals"], ["publish", "Publish courses to the website"], ["enquiries", "See website enquiries"], ["admissions", "Work on applications"], ["viewApplicants", "Read applicant records and invoices"], ["finance", "Record payments and set exchange rates"], ["reports", "See reports, support and certificates"], ["audit", "Read the audit log"]];
/** SYS-01: who can do what. Read only: the rules are set in code and reviewed with every release. */
export default async function Permissions() {
  const me = await getSession(); if (!me || me.role !== "ADMIN") redirect("/dashboard"); const { t } = await getT();
  const branches = await db.branch.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const staff = await db.user.findMany({ where: { role: { in: BRANCH_BOUND as never[] } }, select: { name: true, role: true, branch: { select: { name: true } } }, orderBy: { name: "asc" } });
  return (<><div className="top"><div><h1>{t("Permissions")}</h1><p>{t("Who can do what. Branch managers and admissions officers see only the branch they are assigned to.")}</p></div></div>
    <div className="panel"><div className="tablewrap" tabIndex={0} role="region" aria-label={t("Permissions")}><table id="perm-matrix"><thead><tr><th>{t("Can")}</th>{ROLES.map((r) => <th key={r}>{t(label(r))}</th>)}</tr></thead>
      <tbody>{CAPS.map(([k, text]) => <tr key={k}><td>{t(text)}</td>{ROLES.map((r) => <td key={r} aria-label={can[k](r as never) ? t("Yes") : t("No")}>{can[k](r as never) ? "✓" : "–"}</td>)}</tr>)}
        <tr><td>{t("Lecturer tools (my teaching, lesson reports, grading own classes)")}</td>{ROLES.map((r) => <td key={r}>{r === "LECTURER" ? "✓" : r === "ADMIN" || r === "ACADEMIC" ? "✓" : "–"}</td>)}</tr></tbody></table></div></div>
    <div className="panel" style={{ marginTop: 16 }}><h2>{t("Branch access")}</h2><p style={{ marginTop: 0 }}>{t("Branches")}: {branches.map((b) => b.name).join(", ")}. {t("Limited to one branch: branch managers and admissions officers who have a branch assigned. Everyone else sees all branches. Lecturers see their own classes.")}</p>
      <ul className="tl" id="branch-bound">{staff.map((u) => <li key={u.name + u.role}>{u.name} · {t(label(u.role))} · {u.branch ? <b>{u.branch.name}</b> : <span className="pill warn">{t("No branch (sees all)")}</span>}</li>)}{staff.length === 0 && <li>{t("No branch managers or admissions officers yet.")}</li>}</ul></div></>);
}
