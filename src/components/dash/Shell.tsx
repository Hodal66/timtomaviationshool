"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "./icons";
import { ThemeMenu, LangMenu } from "./ThemeLang";
import { useT } from "@/lib/i18n/client";

export type NavItem = { href: string; label: string; icon: string };
const GROUPS: [string, string[]][] = [
  ["Overview", ["/dashboard", "/executive", "/me"]],
  ["People and admissions", ["/admissions", "/enquiries", "/requests", "/messages", "/support", "/recruitment", "/claims"]],
  ["Teaching and learning", ["/admin/courses", "/timetable", "/attendance", "/assessments", "/exams", "/certificates", "/online", "/resources", "/teach", "/lecturers"]],
  ["Finance and content", ["/payments", "/media"]],
  ["Administration", ["/admin/users", "/templates", "/admin/import", "/admin/cleanup", "/monitoring", "/audit", "/permissions", "/account"]],
];
function group(nav: NavItem[]) {
  const seen = new Set<string>(), out: { title: string; items: NavItem[] }[] = [];
  for (const [title, hrefs] of GROUPS) { const items = hrefs.map((h) => nav.find((n) => n.href === h)).filter(Boolean) as NavItem[]; items.forEach((i) => seen.add(i.href)); if (items.length) out.push({ title, items }); }
  const rest = nav.filter((n) => !seen.has(n.href)); if (rest.length) out.push({ title: "More", items: rest });
  return out;
}
/** Ctrl+K quick jump: type a few letters of any screen you may open. */
function Palette({ nav, onClose }: { nav: NavItem[]; onClose: () => void }) {
  const t = useT(); const router = useRouter(); const [q, setQ] = useState(""); const [i, setI] = useState(0); const ref = useRef<HTMLInputElement>(null);
  const list = useMemo(() => { const s = q.trim().toLowerCase(); return nav.filter((n) => !s || n.label.toLowerCase().includes(s)); }, [q, nav]);
  useEffect(() => { ref.current?.focus(); }, []);
  const go = (n?: NavItem) => { if (n) { onClose(); router.push(n.href); } };
  return (<div className="cmd-back" onMouseDown={onClose}><div className="cmd" role="dialog" aria-modal="true" aria-label={t("Jump to a screen")} onMouseDown={(e) => e.stopPropagation()}>
    <div className="cmd-in"><Icon n="search" size={18} /><input ref={ref} value={q} placeholder={t("Jump to a screen")} aria-label={t("Jump to a screen")} onChange={(e) => { setQ(e.target.value); setI(0); }}
      onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setI(Math.min(i + 1, list.length - 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setI(Math.max(i - 1, 0)); } else if (e.key === "Enter") go(list[i]); else if (e.key === "Escape") onClose(); }} /></div>
    <ul role="listbox">{list.map((n, k) => <li key={n.href} role="option" aria-selected={k === i}><a href={n.href} className={k === i ? "on" : ""} onMouseEnter={() => setI(k)} onClick={(e) => { e.preventDefault(); go(n); }}><Icon n={n.icon} size={18} /><span>{n.label}</span></a></li>)}
      {list.length === 0 && <li className="none">{t("Nothing matches.")}</li>}</ul>
  </div></div>);
}

export function Shell({ brand, nav, user, logout, children }: { brand: string; nav: NavItem[]; user: { name: string; sub: string }; logout: () => void | Promise<void>; children: React.ReactNode }) {
  const t = useT(); const path = usePathname(); const router = useRouter(); const [cmd, setCmd] = useState(false); const [live, setLive] = useState(true); const [stamp, setStamp] = useState(""); const [collapsed, setCollapsed] = useState(false); const [open, setOpen] = useState(false); const [top, setTop] = useState(false);
  useEffect(() => { try { setCollapsed(localStorage.getItem("tas_side") === "1"); } catch { /* ignore */ } }, []);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => { const f = () => setTop(scrollY > 400); addEventListener("scroll", f, { passive: true }); const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false); addEventListener("keydown", k); return () => { removeEventListener("scroll", f); removeEventListener("keydown", k); }; }, []);
  // Live data: the main screens refresh themselves every 30 seconds while the tab is visible and nobody is typing.
  useEffect(() => {
    if (!live || !["/dashboard", "/me", "/admissions", "/enquiries", "/payments", "/messages"].includes(path)) return;
    const id = setInterval(() => { const a = document.activeElement; if (document.visibilityState === "visible" && !(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) && !document.querySelector(".bulk")) { router.refresh(); setStamp(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })); } }, 30000);
    return () => clearInterval(id);
  }, [live, path, router]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setCmd((v) => !v); } }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  const toggle = () => { const n = !collapsed; setCollapsed(n); try { localStorage.setItem("tas_side", n ? "1" : "0"); } catch { /* ignore */ } };
  const cur = nav.find((n) => path === n.href || path.startsWith(n.href + "/"));
  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "U";
  return (<div className="ds" data-collapsed={collapsed} data-open={open}>
    <aside className="ds-side" aria-label={t("Modules")}>
      <a className="ds-brand" href="/"><i>✈</i><span>{brand}</span></a>
      <nav className="ds-nav">{group(nav).map((g) => <div key={g.title} className="ds-grp" role="group" aria-label={t(g.title)}><p className="ds-gt">{t(g.title)}</p>{g.items.map((n) => <a key={n.href} href={n.href} aria-current={cur?.href === n.href ? "page" : undefined} title={n.label}><Icon n={n.icon} /><span>{n.label}</span></a>)}</div>)}</nav>
      <div className="ds-foot"><button className="hide-m" onClick={toggle} aria-label={collapsed ? t("Expand menu") : t("Collapse menu")}><Icon n="panel" size={18} /><span>{collapsed ? t("Expand menu") : t("Collapse menu")}</span></button>
        <form action={logout}><button type="submit"><Icon n="logout" size={18} /><span>{t("Sign out")}</span></button></form></div>
    </aside>
    <div className="ds-back" onClick={() => setOpen(false)} />
    <div className="ds-main">
      <header className="ds-top"><button className="ico ds-burger" aria-label={t("Open menu")} aria-expanded={open} onClick={() => setOpen(!open)}><Icon n={open ? "x" : "menu"} /></button>
        <div className="grow">{cur?.label ?? brand}</div><button className="s cmd-open" onClick={() => setCmd(true)} aria-label={t("Jump to a screen")}><Icon n="search" size={16} /><span className="hide-m">{t("Jump to a screen")}</span><kbd className="hide-m">Ctrl K</kbd></button><button className="s hide-m" aria-pressed={live} title={t("Refresh automatically every 30 seconds")} onClick={() => setLive(!live)}>{live ? "● " + t("Live") : "○ " + t("Paused")}{stamp && live ? " · " + stamp : ""}</button><LangMenu /><ThemeMenu />
        <div className="chip hide-m"><i aria-hidden>{initials}</i><span style={{ lineHeight: 1.2 }}><b style={{ display: "block", fontSize: 13 }}>{user.name}</b><small style={{ color: "var(--muted)" }}>{user.sub}</small></span></div></header>
      <main className="ds-content" id="main">{children}</main>
    </div>
    {cmd && <Palette nav={nav} onClose={() => setCmd(false)} />}
    {top && <button className="ico totop" aria-label={t("Back to top")} onClick={() => scrollTo({ top: 0, behavior: "smooth" })}><Icon n="up" /></button>}
  </div>);
}
