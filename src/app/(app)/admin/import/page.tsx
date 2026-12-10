import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { getT } from "@/lib/i18n/server";
import { COLUMNS, REQUIRED } from "@/lib/import";
import { ImportWizard } from "@/components/ImportWizard";
export const dynamic = "force-dynamic";

/** SYS-05: bring existing students and applicants in from a spreadsheet. */
export default async function ImportPage() {
  const me = await getSession(); if (!me || !can.dataImport(me.role)) redirect("/dashboard"); const { t } = await getT();
  return (<><div className="top"><div><h1>{t("Data import")}</h1><p>{t("Bring existing students and applicants in from a spreadsheet. The file is checked first; nothing is saved until you press Import, and then all rows are saved together.")}</p></div></div><ImportWizard columns={[...COLUMNS]} required={[...REQUIRED]} /></>);
}
