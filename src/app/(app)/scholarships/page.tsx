import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { branchScope, viaApplicant, mayUseApplicant } from "@/lib/scope";
import { db } from "@/lib/db";
import { requestAward, decideAward, listAwards, AWARD_TYPES } from "@/lib/awards";
import { DataTable, type Col, type Row } from "@/components/dash/DataTable";
import { getT } from "@/lib/i18n/server";
export const dynamic = "force-dynamic";

const back = (e?: string | null, ok?: string) => { revalidatePath("/scholarships"); revalidatePath("/payments"); redirect("/scholarships" + (e ? "?e=" + encodeURIComponent(e) : ok ? "?ok=" + encodeURIComponent(ok) : "")); };
async function request(fd: FormData) {
  "use server";
  const s = await getSession(); if (!s || !can.awards(s.role)) throw new Error("Not allowed");
  const ref = String(fd.get("ref") ?? "").trim(); const a = await db.applicant.findFirst({ where: { reference: ref }, select: { id: true } });
  if (a && !(await mayUseApplicant(s, a.id))) return back("No applicant has that reference.");
  back(await requestAward({ applicantRef: ref, type: String(fd.get("type")), mode: String(fd.get("mode")), value: Number(String(fd.get("value") ?? "").replace(/\D/g, "")) || 0, sponsor: String(fd.get("sponsor") ?? ""), reason: String(fd.get("reason") ?? "") }, { uid: s.uid, name: s.name, role: s.role }), "Request sent for approval.");
}
async function decide(fd: FormData, approve: boolean) {
  const s = await getSession(); if (!s || !can.finance(s.role)) throw new Error("Not allowed");
  back(await decideAward(String(fd.get("id")), approve, String(fd.get("note") ?? ""), { uid: s.uid, name: s.name, role: s.role }), "Decision saved.");
}
async function approveIt(fd: FormData) { "use server"; return decide(fd, true); }
async function refuseIt(fd: FormData) { "use server"; return decide(fd, false); }

export default async function Page({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const me = await getSession(); if (!me || !can.awards(me.role)) redirect("/dashboard");
  const { t } = await getT(); const q = await searchParams; const isFin = can.finance(me.role);
  const rows = await listAwards(viaApplicant(await branchScope(me)));
  const waiting = rows.filter((r) => r.status === "REQUESTED");
  const cols: Col[] = [{ key: "when", label: t("Requested") }, { key: "who", label: t("Student") }, { key: "ref", label: t("Reference") }, { key: "type", label: t("Type"), filter: true }, { key: "what", label: t("Worth") }, { key: "status", label: t("Status"), filter: true }, { key: "by", label: t("Requested by") }, { key: "dec", label: t("Decided by") }, { key: "applied", label: t("Tuition reduced (RWF)") }];
  const dr = rows.map((r): Row => ({ id: r.id, v: { when: r.createdAt.toISOString().slice(0, 10), who: r.applicant.fullName, ref: r.applicant.reference ?? "", type: t(r.type.charAt(0) + r.type.slice(1).toLowerCase()), what: r.mode === "PERCENT" ? r.value + "%" : "RWF " + r.value.toLocaleString("en-US"), status: t(r.status === "REQUESTED" ? "Waiting" : r.status === "APPROVED" ? "Approved" : "Refused"), by: r.requestedBy, dec: r.decidedBy ?? "", applied: r.appliedRwf } }));
  return (<><div className="top"><div><h1>{t("Scholarships and discounts")}</h1><p>{t("Ask for a scholarship, discount or sponsorship for an admitted student. A different Finance person approves it, and the tuition invoices are reduced automatically.")}</p></div></div>
    {q.e && <p className="msg err" role="alert">{t(q.e)}</p>}{q.ok && <p className="msg ok" role="status">{t(q.ok)}</p>}
    <form action={request} className="panel" style={{ display: "grid", gap: 8, marginBottom: 16, maxWidth: 720 }}><h2 style={{ margin: 0 }}>{t("New request")}</h2>
      <label>{t("Student reference")}<input name="ref" required placeholder="TAS-…" /></label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <label>{t("Type")}<select name="type">{AWARD_TYPES.map((x) => <option key={x} value={x}>{t(x.charAt(0) + x.slice(1).toLowerCase())}</option>)}</select></label>
        <label>{t("Given as")}<select name="mode"><option value="PERCENT">{t("Percentage of the fee")}</option><option value="FIXED">{t("Fixed amount (RWF)")}</option></select></label>
        <label>{t("Value")}<input name="value" inputMode="numeric" required style={{ width: 120 }} /></label></div>
      <label>{t("Sponsor (for sponsorship)")}<input name="sponsor" /></label>
      <label>{t("Reason")}<textarea name="reason" rows={2} required /></label>
      <button className="btn" style={{ justifySelf: "start" }}>{t("Send for approval")}</button></form>
    {waiting.length > 0 && <div className="panel" style={{ marginBottom: 16 }}><h2>{t("Waiting for a decision")} <span className="pill warn">{waiting.length}</span></h2>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>{waiting.map((r) => <li key={r.id}><b>{r.applicant.fullName}</b> ({r.applicant.reference}): {t(r.type.charAt(0) + r.type.slice(1).toLowerCase())}, {r.mode === "PERCENT" ? r.value + "%" : "RWF " + r.value.toLocaleString("en-US")}{r.sponsor ? `, ${r.sponsor}` : ""}. {r.reason} <i style={{ color: "var(--muted)" }}>({r.requestedBy})</i>
        {isFin ? <form style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}><input type="hidden" name="id" value={r.id} /><input name="note" aria-label={t("Note")} placeholder={t("Note (needed to refuse)")} style={{ minWidth: 220 }} /><button className="s" formAction={approveIt}>{t("Approve")}</button><button className="s danger" formAction={refuseIt}>{t("Refuse")}</button></form> : <span style={{ color: "var(--muted)" }}> {t("Finance decides.")}</span>}</li>)}</ul></div>}
    <div className="panel"><h2>{t("All requests")}</h2><DataTable id="awards" cols={cols} rows={dr} exportName="scholarships" empty={t("No requests yet.")} /></div></>);
}
