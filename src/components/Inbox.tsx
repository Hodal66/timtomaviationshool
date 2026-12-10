"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/client";

type Data = { items: { id: string; subject: string; body: string; at: string; read: boolean; category: string }[]; unread: number; prefs: Record<string, Record<string, boolean>>; locked: string[]; consent: { WHATSAPP: boolean } };
const CH = ["IN_APP", "EMAIL", "WHATSAPP"]; const CAT = ["ADMISSION", "PAYMENT", "ATTENDANCE", "LEARNING", "EXAMS", "SUPPORT", "GENERAL"];
const chName: Record<string, string> = { IN_APP: "In the app", EMAIL: "Email", WHATSAPP: "WhatsApp" };
const post = (b: object) => fetch("/api/me/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
/** The count of unread messages, for the tab label. */
export function useUnread(refresh = 0) { const [n, setN] = useState(0); useEffect(() => { fetch("/api/me/notifications").then((r) => (r.ok ? r.json() : null)).then((j) => j && setN(j.unread)).catch(() => {}); }, [refresh]); return n; }
/** NTF-02, 11, 12: messages from the School, what to receive and where, and WhatsApp consent. */
export function Inbox({ onRead }: { onRead?: () => void }) {
  const t = useT(); const [d, setD] = useState<Data | null>(null); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const pending = useRef(0);
  const load = useCallback(async (force = false) => { try { const r = await fetch("/api/me/notifications"); const j = await r.json(); if (r.ok) { if (force || pending.current === 0) setD(j); } else setErr(j.error ?? t("Something went wrong. Try again.")); } catch { setErr(t("No connection. Try again.")); } }, [t]);
  useEffect(() => { load(); }, [load]);
  const send = async (b: object, ok: string) => { setMsg(""); pending.current++; try { const r = await post(b); const j = await r.json().catch(() => ({})); if (!r.ok) { setMsg(j.error ?? t("Something went wrong. Try again.")); await load(true); } else { setMsg(ok); if (pending.current === 1) await load(true); onRead?.(); } } finally { pending.current--; } };
  if (err) return <div className="panel"><p className="err" role="alert">{err}</p></div>; if (!d) return <div className="panel"><p role="status">{t("Loading...")}</p></div>;
  return (<div style={{ display: "grid", gap: 16 }} id="inbox"><div className="panel"><div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><h2 style={{ margin: 0 }}>{t("Messages from the School")} {d.unread > 0 && <span className="pill warn" id="unread-count">{d.unread}</span>}</h2>{d.unread > 0 && <button className="s" onClick={() => send({ action: "read" }, t("All marked as read."))}>{t("Mark all as read")}</button>}</div>
    {d.items.length === 0 ? <p className="empty">{t("No messages yet.")}</p> : <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "grid", gap: 8 }}>{d.items.map((i) => <li key={i.id} data-msg={i.subject} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 10, background: i.read ? "transparent" : "var(--accent-soft, rgba(80,120,255,.08))" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><b>{i.subject}</b><small style={{ color: "var(--muted)" }}>{i.at.slice(0, 16).replace("T", " ")}</small></div><p style={{ margin: "4px 0", whiteSpace: "pre-wrap" }}>{i.body}</p>{!i.read && <button className="s" onClick={() => send({ action: "read", id: i.id }, t("Marked as read."))}>{t("Mark as read")}</button>}</li>)}</ul>}</div>
    <div className="panel" id="prefs"><h2>{t("What you receive")}</h2><p style={{ marginTop: 0, color: "var(--muted)" }}>{t("Choose where each kind of message reaches you. Messages about your admission, payments, attendance and exams always arrive.")}</p>
      <div className="tablewrap" tabIndex={0} role="region" aria-label={t("What you receive")}><table><thead><tr><th>{t("Kind of message")}</th>{CH.map((c) => <th key={c}>{t(chName[c])}</th>)}</tr></thead><tbody>{CAT.map((c) => <tr key={c}><td>{t(c.charAt(0) + c.slice(1).toLowerCase())}{d.locked.includes(c) && <small style={{ color: "var(--muted)" }}> · {t("always sent")}</small>}</td>{CH.map((ch) => <td key={ch}><input type="checkbox" aria-label={`${c} ${ch}`} data-pref={`${c}:${ch}`} checked={d.prefs[c]?.[ch] ?? true} disabled={d.locked.includes(c)} onChange={(e) => { const v = e.target.checked; setD({ ...d, prefs: { ...d.prefs, [c]: { ...d.prefs[c], [ch]: v } } }); send({ action: "pref", category: c, channel: ch, enabled: v }, t("Saved.")); }} /></td>)}</tr>)}</tbody></table></div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}><input type="checkbox" id="wa-consent" checked={d.consent.WHATSAPP} onChange={(e) => { const v = e.target.checked; setD({ ...d, consent: { WHATSAPP: v } }); send({ action: "consent", channel: "WHATSAPP", granted: v }, v ? t("WhatsApp messages are on.") : t("WhatsApp messages are off. We will not message you on WhatsApp.")); }} /> {t("The School may message me on WhatsApp")}</label>
      {msg && <p role="status" id="inbox-msg" style={{ margin: "8px 0 0" }}>{msg}</p>}</div></div>);
}
