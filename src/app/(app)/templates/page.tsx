import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { getT } from "@/lib/i18n/server";
import { DEFAULTS, listTemplates } from "@/lib/templates";
export const dynamic = "force-dynamic";

/** SYS-04: the wording of every message and of the admission letter, edited here instead of in code. */
export default async function Templates() {
  const me = await getSession(); if (!me || !can.templates(me.role)) redirect("/dashboard"); const { t } = await getT(); const rows = await listTemplates();
  const Table = ({ kind, title }: { kind: "MESSAGE" | "LETTER"; title: string }) => (<div className="panel tbl" style={{ marginBottom: 16 }}><h2>{t(title)}</h2><table><thead><tr><th>{t("Template")}</th><th>{t("In use")}</th><th>{t("Last published")}</th><th></th></tr></thead><tbody>
    {DEFAULTS.filter((d) => d.kind === kind).map((d) => { const r = rows.find((x) => x.kind === kind && x.key === d.key); const live = !!r?.liveBody; const draft = !!r && (r.body !== r.liveBody || r.subject !== r.liveSubject);
      return <tr key={d.key} data-tpl={`${kind}:${d.key}`}><td>{t(d.label)}</td><td><span className={`pill ${live ? "ok" : ""}`}>{live ? `${t("Edited")} · v${r!.version}` : t("Built-in")}</span>{draft && <span className="pill warn" style={{ marginLeft: 6 }}>{t("Unpublished draft")}</span>}</td><td>{r?.publishedAt ? r.publishedAt.toISOString().slice(0, 10) : ""}</td><td><Link href={`/templates/${kind}/${d.key}`}>{t("Edit")}</Link></td></tr>; })}</tbody></table></div>);
  return (<><div className="top"><div><h1>{t("Templates")}</h1><p>{t("Change the wording of the messages students receive and of the admission letter. Edit a draft, preview it with sample details, then publish. Until you publish, the built-in text is used.")}</p></div></div>
    <Table kind="MESSAGE" title="Messages" /><Table kind="LETTER" title="Admission letter" /></>);
}
