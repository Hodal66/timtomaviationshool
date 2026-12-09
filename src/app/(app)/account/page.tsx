import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { changePassword, MIN_PASSWORD } from "@/lib/account";
import { limited, clientIp } from "@/lib/ratelimit";
import { headers } from "next/headers";
export const dynamic = "force-dynamic";

async function change(fd: FormData) {
  "use server";
  const s = await getSession(); if (!s) redirect("/login"); if (limited(`pw-ip:${clientIp(await headers())}`, 30, 15 * 60e3)) redirect("/account?e=" + encodeURIComponent("Too many attempts. Wait a few minutes."));
  const err = await changePassword(s.uid, String(fd.get("current") ?? ""), String(fd.get("next") ?? ""), String(fd.get("confirm") ?? ""));
  redirect("/account?" + (err ? "e=" + encodeURIComponent(err) : "ok=1"));
}
/** Every staff member's own page: who they are and a way to change their own password. */
export default async function Account({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const me = await getSession(); if (!me) redirect("/login"); const { t } = await getT(); const sp = await searchParams;
  const u = await db.user.findUnique({ where: { id: me.uid }, select: { email: true, name: true, role: true, createdAt: true } });
  return (<><div className="top"><div><h1>{t("My account")}</h1><p>{t("Your details and your password.")}</p></div></div>
    {sp.e && <p className="err" role="alert">{sp.e}</p>}{sp.ok && <p className="ok" role="status" id="pw-ok">{t("Your password was changed. Use it the next time you sign in.")}</p>}
    <div className="grid2"><div className="panel"><h2>{t("Details")}</h2><p style={{ margin: 0 }}><b>{u?.name}</b><br />{u?.email}<br />{t("Role")}: {me.role.replace(/_/g, " ").toLowerCase()}<br /><small style={{ color: "var(--muted)" }}>{t("Created")} {u?.createdAt.toISOString().slice(0, 10)}</small></p></div>
      <form className="panel" style={{ display: "grid", gap: 8 }} action={change} id="pw-form"><h2 style={{ margin: 0 }}>{t("Change my password")}</h2>
        <label htmlFor="pw-c">{t("Current password")}</label><input id="pw-c" name="current" type="password" required autoComplete="current-password" />
        <label htmlFor="pw-n">{t("New password")}</label><input id="pw-n" name="next" type="password" required minLength={MIN_PASSWORD} autoComplete="new-password" /><small style={{ color: "var(--muted)" }}>{t("At least {n} characters, with letters and a number.", { n: MIN_PASSWORD })}</small>
        <label htmlFor="pw-r">{t("Repeat the new password")}</label><input id="pw-r" name="confirm" type="password" required minLength={MIN_PASSWORD} autoComplete="new-password" />
        <button className="p" type="submit" style={{ justifySelf: "start" }}>{t("Change password")}</button></form></div></>);
}
