import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { audit } from "@/lib/audit";
import { cleanDemoData } from "@/lib/demo-cleanup";
export const dynamic = "force-dynamic";

const PHRASE = "DELETE DEMO DATA";
async function apply(fd: FormData) {
  "use server";
  const s = await getSession(); if (!s || !can.dataImport(s.role)) throw new Error("Not allowed");
  if (fd.get("snapshot") !== "yes" || String(fd.get("phrase") ?? "").trim() !== PHRASE) redirect("/admin/cleanup?e=" + encodeURIComponent(`Tick the snapshot box and type ${PHRASE} exactly.`));
  const r = await cleanDemoData(db, { apply: true });
  await audit({ uid: s.uid, name: s.name, role: s.role }, "demo.cleanup", "Cleanup", null, r.refused ? `Demo clean-up refused: ${r.refused}` : `Demo data removed: ${r.applicants} applicants, ${r.payments} payments, ${r.certificates} certificates`, r);
  revalidatePath("/admin/cleanup"); redirect("/admin/cleanup?done=" + (r.refused ? "refused" : "1"));
}

/** One-time clean-up of the sample records the seed once created. Shows exactly what would go, and deletes only after a typed confirmation. */
export default async function Cleanup({ searchParams }: { searchParams: Promise<{ e?: string; done?: string }> }) {
  const me = await getSession(); if (!me || !can.dataImport(me.role)) redirect("/dashboard"); const sp = await searchParams; const r = await cleanDemoData(db);
  const total = r.applicants + r.payments + r.certificates + r.slots + r.groups + r.rooms + r.lecturers;
  return (<><div className="top"><div><h1>Demo data clean-up</h1><p>Removes the sample students, payments, certificates, timetable and lecturers that were loaded for demonstrations. Real records are never matched. This page only reads until you confirm below.</p></div></div>
    {sp.e && <p className="panel err" role="alert" id="cl-err">{sp.e}</p>}{sp.done === "1" && <p className="panel" role="status" id="cl-done">The demo data was removed and the action is in the audit log.</p>}{sp.done === "refused" && <p className="panel err" role="alert">The clean-up was refused. See below.</p>}
    <div className="panel" id="cl-report"><h2 style={{ marginTop: 0 }}>What would be removed</h2>
      {r.refused ? <p className="err" role="alert" id="cl-refused">Refused: {r.refused}</p> : total === 0 ? <p id="cl-none">No demo data found. Nothing to remove.</p> : <ul style={{ margin: 0 }}><li id="cl-applicants">{r.applicants} applicants</li><li>{r.payments} payments</li><li>{r.certificates} certificates</li><li>{r.slots} timetable slots</li><li>{r.groups} class groups</li><li>{r.rooms} rooms</li><li>{r.lecturers} lecturers</li></ul>}
      {r.kept.length > 0 && <><h3>Kept</h3><ul style={{ margin: 0 }}>{r.kept.map((k) => <li key={k}>{k}</li>)}</ul></>}</div>
    {!r.refused && total > 0 && <form action={apply} className="panel" id="cl-form" style={{ display: "grid", gap: 10, marginTop: 16 }}><h2 style={{ margin: 0 }}>Delete</h2><p style={{ margin: 0 }}>This cannot be undone from the app. Take a Neon snapshot first.</p>
      <label style={{ display: "flex", gap: 8 }}><input type="checkbox" name="snapshot" value="yes" required /> I have taken a Neon snapshot of this database.</label>
      <label>Type <b>{PHRASE}</b> to confirm<br /><input name="phrase" autoComplete="off" required style={{ width: "100%" }} /></label><button type="submit" id="cl-apply">Delete demo data</button></form>}</>);
}
