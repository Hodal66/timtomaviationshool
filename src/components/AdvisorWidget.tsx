"use client";
import { useEffect, useRef, useState } from "react";

type M = { role: "user" | "assistant"; content: string };
/** Turns "/courses/some-slug" in a reply into a link. Only that path shape is ever linked. */
function Text({ text }: { text: string }) {
  return <>{text.split(/(\/courses\/[a-z0-9-]+|\/apply\b)/g).map((p, i) => (/^\/(courses\/[a-z0-9-]+|apply)$/.test(p) ? <a key={i} href={p}>{p}</a> : p))}</>;
}
export function AdvisorWidget() {
  const [open, setOpen] = useState(false); const [msgs, setMsgs] = useState<M[]>([]); const [q, setQ] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null); const input = useRef<HTMLInputElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, busy]);
  useEffect(() => { if (open) input.current?.focus(); const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [open]);
  async function send(e: React.FormEvent) {
    e.preventDefault(); const text = q.trim(); if (!text || busy) return;
    const next: M[] = [...msgs, { role: "user", content: text }]; setMsgs(next); setQ(""); setBusy(true); setErr("");
    const r = await fetch("/api/ai/advisor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: next }) }).catch(() => null);
    const b = r ? await r.json().catch(() => ({})) : {}; setBusy(false);
    if (r?.ok && b.reply) setMsgs([...next, { role: "assistant", content: b.reply }]); else setErr(b.error ?? "Could not reach the advisor. Please try again.");
  }
  return (<>
    <button className="adv-fab" aria-expanded={open} aria-controls="adv" onClick={() => setOpen(!open)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg><span>Find my course</span></button>
    {open && <section id="adv" className="adv" role="dialog" aria-label="Course advisor">
      <header><b>Course advisor</b><button onClick={() => setOpen(false)} aria-label="Close">×</button></header>
      <div className="adv-body" aria-live="polite">
        <p className="adv-m a">Hello! Tell me what you like to do or the career you want, and I will suggest programmes. I am an AI assistant and can make mistakes; the course page and admissions office have the final details.</p>
        {msgs.map((m, i) => <p key={i} className={`adv-m ${m.role === "user" ? "u" : "a"}`}><Text text={m.content} /></p>)}
        {busy && <p className="adv-m a" aria-label="Writing">…</p>}{err && <p className="adv-err" role="alert">{err}</p>}<div ref={end} />
      </div>
      <form onSubmit={send}><label className="sr" htmlFor="advq">Your question</label><input id="advq" ref={input} value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="For example: I like working with people" autoComplete="off" /><button className="btn pri sm" type="submit" disabled={busy || !q.trim()}>Send</button></form>
      <small>Please do not type your name, phone or email here.</small>
    </section>}
  </>);
}
