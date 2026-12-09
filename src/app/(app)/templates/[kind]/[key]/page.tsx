import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { getT } from "@/lib/i18n/server";
import { defOf, SAMPLE } from "@/lib/templates";
import { emailConfigured } from "@/lib/notify";
import { TemplateEditor } from "@/components/TemplateEditor";
export const dynamic = "force-dynamic";

export default async function EditTemplate({ params }: { params: Promise<{ kind: string; key: string }> }) {
  const me = await getSession(); if (!me || !can.templates(me.role)) redirect("/dashboard"); const { t } = await getT(); const { kind, key } = await params;
  if (kind !== "MESSAGE" && kind !== "LETTER") notFound(); const d = defOf(kind, key); if (!d) notFound(); const r = await db.template.findUnique({ where: { kind_key: { kind, key } } });
  return (<><div className="top"><div><p><Link href="/templates">← {t("Templates")}</Link></p><h1>{t(d.label)}</h1>{d.note && <p>{t(d.note)}</p>}</div></div>
    <TemplateEditor kind={kind} tkey={key} label={d.label} vars={d.vars} sample={SAMPLE} defSubject={d.subject ?? null} defBody={d.body} subject={r?.subject ?? d.subject ?? null} body={r?.body ?? d.body} liveBody={r?.liveBody ?? null} version={r?.version ?? 0} publishedAt={r?.publishedAt?.toISOString() ?? null} updatedBy={r?.updatedBy ?? null} canTest={emailConfigured()} /></>);
}
