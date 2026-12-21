import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/session";
import { OPEN_ROLES, openTestMode } from "@/lib/open-test";
import { can } from "@/lib/perm";
import { db } from "@/lib/db";
import { getT, dictFor } from "@/lib/i18n/server";
import { I18nProvider } from "@/lib/i18n/client";
import { Shell, type NavItem } from "@/components/dash/Shell";

async function logout() { "use server"; await destroySession(); redirect("/login"); }
const ROLE: Record<string, string> = { ADMIN: "Administrator", ADMISSIONS: "Admissions", FINANCE: "Finance", ACADEMIC: "Academic", MARKETING: "Marketing", BRANCH_MANAGER: "Branch manager", LECTURER: "Lecturer" };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!(await db.user.findUnique({ where: { id: s.uid }, select: { active: true } }))?.active) redirect("/login"); // archived while signed in: cookies cannot be cleared during rendering, so the account is simply refused
  const { t, lang } = await getT(); const r = s.role;
  const nav: (NavItem | false)[] = [
    { href: "/dashboard", label: t("Dashboard"), icon: "home" }, can.reports(r) && { href: "/executive", label: t("Executive"), icon: "chart" },
    can.viewApplicants(r) && { href: "/admissions", label: t("Admissions"), icon: "users" }, can.enquiries(r) && { href: "/enquiries", label: t("Enquiries"), icon: "mail" },
    can.admissions(r) && { href: "/requests", label: t("Requests"), icon: "file" }, can.reports(r) && { href: "/support", label: t("Support"), icon: "mail" }, can.admissions(r) && { href: "/messages", label: t("Messages"), icon: "mail" }, can.editContent(r) && { href: "/admin/courses", label: t("Courses"), icon: "book" },
    r === "ADMIN" && { href: "/admin/users", label: t("Staff"), icon: "user" }, can.editContent(r) && { href: "/media", label: t("Media"), icon: "image" }, can.viewApplicants(r) && { href: "/payments", label: t("Payments"), icon: "card" }, can.awards(r) && { href: "/scholarships", label: t("Scholarships"), icon: "award" },
    ["ADMIN", "ACADEMIC", "LECTURER"].includes(r) && { href: "/assessments", label: t("Assessments"), icon: "chart" }, ["ADMIN", "ACADEMIC", "ADMISSIONS"].includes(r) && { href: "/exams", label: t("Exams"), icon: "file" }, can.reports(r) && { href: "/certificates", label: t("Certificates"), icon: "award" }, r === "LECTURER" && { href: "/teach", label: t("My teaching"), icon: "book" }, ["ADMIN", "ACADEMIC", "LECTURER"].includes(r) && { href: "/resources", label: t("Resources"), icon: "file" }, ["ADMIN", "ACADEMIC", "BRANCH_MANAGER", "FINANCE"].includes(r) && { href: "/lecturers", label: t("Lecturers"), icon: "users" }, ["ADMIN", "ACADEMIC", "BRANCH_MANAGER", "FINANCE"].includes(r) && { href: "/claims", label: t("Pay claims"), icon: "money" }, ["ADMIN", "ACADEMIC", "BRANCH_MANAGER"].includes(r) && { href: "/recruitment", label: t("Recruitment"), icon: "user" }, { href: "/timetable", label: t("Timetable"), icon: "cal" }, ["ADMIN", "ACADEMIC", "BRANCH_MANAGER", "LECTURER"].includes(r) && { href: "/online", label: t("Online classes"), icon: "cal" }, { href: "/attendance", label: t("Attendance"), icon: "check" },
   can.templates(r) && { href: "/templates", label: t("Templates"), icon: "file" }, can.dataImport(r) && { href: "/admin/import", label: t("Data import"), icon: "file" }, can.monitoring(r) && { href: "/monitoring", label: t("Monitoring"), icon: "file" }, can.audit(r) && { href: "/audit", label: t("Audit log"), icon: "file" }, r === "ADMIN" && { href: "/permissions", label: t("Permissions"), icon: "users" }, { href: "/account", label: t("My account"), icon: "user" },
  ];
  return <I18nProvider lang={lang} dict={dictFor(lang)}><Shell brand="TAS-One" nav={nav.filter(Boolean) as NavItem[]} user={{ name: s.name, sub: t(ROLE[r] ?? r) }} logout={logout}>{openTestMode() && <div role="status" id="open-test-banner" style={{ background: "#b42318", color: "#fff", padding: "8px 14px", fontSize: 13, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}><b>Open test mode: sign-in is off.</b><span>You are viewing as {ROLE[r] ?? r}. Switch to:</span>{OPEN_ROLES.filter((x) => x !== r).map((x) => <a key={x} href={`/api/open-test/role?role=${x}`} style={{ color: "#fff", textDecoration: "underline" }}>{ROLE[x] ?? x}</a>)}</div>}{children}</Shell></I18nProvider>;
}
