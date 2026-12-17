"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { CourseCard, type CardCourse } from "./CourseCard";

type C = CardCourse & { areaId: string };
export function Catalogue({ courses, areas }: { courses: C[]; areas: { id: string; label: string; count: number }[] }) {
  const [q, setQ] = useState("");
  const [area, setArea] = useState("all");
  const [ready, setReady] = useState(false);
  const [sort, setSort] = useState("rec");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => { const a = document.activeElement; if (e.key === "/" && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { e.preventDefault(); box.current?.focus(); } }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  useEffect(() => { // read filters from the link after load so the page itself can be cached
    const u = new URL(location.href), a = u.searchParams.get("area") ?? "all";
    setQ(u.searchParams.get("q") ?? ""); setArea(areas.some((x) => x.id === a) ? a : "all"); setReady(true); if (u.hash === "#cq") box.current?.focus();
  }, [areas]);
  useEffect(() => {
    if (!ready) return;
    const u = new URL(location.href); q ? u.searchParams.set("q", q) : u.searchParams.delete("q"); area !== "all" ? u.searchParams.set("area", area) : u.searchParams.delete("area");
    history.replaceState(null, "", u);
  }, [q, area, ready]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const out = courses.filter((c) => (area === "all" || c.areaId === area) && (!t || `${c.name} ${c.summary ?? ""} ${c.areaLabel}`.toLowerCase().includes(t)));
    if (sort === "az") out.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === "short") out.sort((a, b) => (a.durationMonths ?? 999) - (b.durationMonths ?? 999));
    else if (sort === "long") out.sort((a, b) => (b.durationMonths ?? 0) - (a.durationMonths ?? 0));
    return out;
  }, [courses, q, area, sort]);
  return (<>
    <div className="tools sticky">
      <div className="srow">
        <div className="search"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.3-4.3" /></svg>
          <label className="sr" htmlFor="cq">Search programmes</label><input ref={box} id="cq" type="search" placeholder="Search programmes, for example cabin crew" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
          {q ? <button type="button" className="clr" aria-label="Erase text" onClick={() => { setQ(""); box.current?.focus(); }}>×</button> : <kbd aria-hidden="true">/</kbd>}</div>
        <label className="sr" htmlFor="cs">Sort programmes</label>
        <select id="cs" value={sort} onChange={(e) => setSort(e.target.value)}><option value="rec">Recommended</option><option value="az">Name A to Z</option><option value="short">Shortest first</option><option value="long">Longest first</option></select>
      </div>
      <div className="chips" role="group" aria-label="Filter by subject area">
        <button className="chip" aria-pressed={area === "all"} onClick={() => setArea("all")}>All<small>{courses.length}</small></button>
        {areas.map((a) => <button key={a.id} className="chip" aria-pressed={area === a.id} onClick={() => setArea(a.id)}>{a.label}<small>{a.count}</small></button>)}
      </div>
    </div>
    <p className="count" role="status" aria-live="polite">{list.length === 1 ? "1 programme" : `${list.length} programmes`}</p>
    {list.length === 0 ? <div className="empty"><b>No programmes match your search.</b><br />Try a different word or clear the filter.<span className="sugg">{areas.slice(0, 5).map((a) => <button key={a.id} className="chip" onClick={() => { setQ(""); setArea(a.id); }}>{a.label}</button>)}</span><p style={{ marginTop: 16 }}><button className="btn ghost sm" onClick={() => { setQ(""); setArea("all"); }}>Clear search</button></p></div> :
      <div className="cgrid2">{list.map((c, i) => <CourseCard key={c.id} c={c} q={q} priority={i < 3} />)}</div>}
  </>);
}
