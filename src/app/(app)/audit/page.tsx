import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { getT } from "@/lib/i18n/server";
import { listAudit } from "@/lib/audit";
import { DataTable, type Col, type Row } from "@/components/dash/DataTable";
export const dynamic = "force-dynamic";

/** SYS-03: who changed grades, payments, certificates, pay and accounts, and when. Read only. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<{ q?: string; entity?: string; actor?: string; from?: string; to?: string }> }) {
  const me = await getSession(); if (!me || !can.audit(me.role)) redirect("/dashboard"); const { t } = await getT(); const sp = await searchParams;
  const rows = await listAudit({ ...sp, take: 1000 });
  const cols: Col[] = [{ key: "at", label: t("When"), sortable: true }, { key: "actor", label: t("Who"), sortable: true, filter: true }, { key: "role", label: t("Role"), filter: true }, { key: "entity", label: t("Record type"), filter: true }, { key: "action", label: t("Action"), filter: true }, { key: "summary", label: t("What changed") }, { key: "id", label: t("Record"), hidden: true }];
  const data: Row[] = rows.map((r) => ({ id: r.id, v: { at: r.at.toISOString().slice(0, 16).replace("T", " "), actor: r.actorName, role: r.actorRole ?? "", entity: r.entity, action: r.action, summary: r.summary, id: r.entityId ?? "" } }));
  const ENT = ["Import", "Template", "Assessment", "Appeal", "Certificate", "Lecturer", "ProfileChange", "User", "PaymentClaim", "Invoice", "Payment", "Statement", "ExchangeRate", "Applicant", "JobApplication"];
  return (<><div className="top"><div><h1>{t("Audit log")}</h1><p>{t("Every change to marks, payments, certificates, pay and accounts: who made it and when. Entries cannot be edited or deleted here.")}</p></div></div>
    <form className="panel" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end", marginBottom: 16 }} id="audit-filter">
      <label>{t("Search")}<br /><input name="q" defaultValue={sp.q} /></label><label>{t("Who")}<br /><input name="actor" defaultValue={sp.actor} /></label>
      <label>{t("Record type")}<br /><select name="entity" defaultValue={sp.entity ?? ""}><option value="">{t("All")}</option>{ENT.map((e) => <option key={e}>{e}</option>)}</select></label>
      <label>{t("From")}<br /><input type="date" name="from" defaultValue={sp.from} /></label><label>{t("To")}<br /><input type="date" name="to" defaultValue={sp.to} /></label><button type="submit">{t("Filter")}</button></form>
    <div className="panel"><DataTable id="audit" cols={cols} rows={data} exportName="audit-log" empty={t("No entries match.")} /></div></>);
}
