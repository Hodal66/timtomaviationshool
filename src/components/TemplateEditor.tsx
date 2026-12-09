"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { render, placeholders, VAR_HELP } from "@/lib/templates-client";

type Props = { kind: "MESSAGE" | "LETTER"; tkey: string; label: string; vars: string[]; sample: Record<string, string>; defSubject: string | null; defBody: string; subject: string | null; body: string; liveBody: string | null; version: number; publishedAt: string | null; updatedBy: string | null; canTest: boolean };
/** SYS-04: edit a message or letter text with a live preview, then save a draft, publish, test or go back to the built-in text. */
export function TemplateEditor(p: Props) {
  const t = useT(); const router = useRouter(); const [subject, setSubject] = useState(p.subject ?? p.defSubject ?? ""); const [body, setBody] = useState(p.body); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState(false); const area = useRef<HTMLTextAreaElement>(null);
  const post = async (action: string, ok: string) => { setBusy(true); setMsg(null); try { const r = await fetch("/api/templates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, kind: p.kind, key: p.tkey, subject: p.kind === "MESSAGE" ? subject : null, body }) }); const j = await r.json().catch(() => ({})); if (!r.ok) setMsg({ ok: false, text: j.error ?? t("Something went wrong. Try again.") }); else { setMsg({ ok: true, text: action === "test" ? `${ok} ${j.to}` : ok }); if (action !== "test") router.refresh(); if (action === "reset") { setSubject(p.defSubject ?? ""); setBody(p.defBody); } } } catch { setMsg({ ok: false, text: t("No connection. Try again.") }); } setBusy(false); };
  const insert = (v: string) => { const el = area.current; const tag = `{{${v}}}`; if (!el) return setBody(body + tag); const a = el.selectionStart, b = el.selectionEnd; setBody(body.slice(0, a) + tag + body.slice(b)); setTimeout(() => { el.focus(); el.selectionStart = el.selectionEnd = a + tag.length; }, 0); };
  const bad = placeholders(`${p.kind === "MESSAGE" ? subject : ""}\n${body}`).filter((x) => !p.vars.includes(x)); const live = !!p.liveBody; const dirty = body.trim() !== p.defBody.trim() || (p.kind === "MESSAGE" && subject.trim() !== (p.defSubject ?? "").trim());
  return (<div style={{ display: "grid", gap: 16 }} id="tpl-editor">
    <div className="panel"><p style={{ margin: 0 }}>{live ? <span className="pill ok" id="tpl-state">{t("Live")} · v{p.version}</span> : <span className="pill" id="tpl-state">{t("Built-in text")}</span>} {p.updatedBy && <small style={{ color: "var(--muted)" }}>{t("Last edited by")} {p.updatedBy}</small>}</p></div>
    <div className="panel" style={{ display: "grid", gap: 10 }}>
      {p.kind === "MESSAGE" && <label>{t("Subject")}<br /><input id="tpl-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} style={{ width: "100%" }} /></label>}
      <label>{t("Message")}<br /><textarea id="tpl-body" ref={area} value={body} onChange={(e) => setBody(e.target.value)} rows={p.kind === "MESSAGE" ? 12 : 6} maxLength={4000} style={{ width: "100%", fontFamily: "inherit" }} /></label>
      <div><b>{t("Insert a detail")}</b><div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>{p.vars.filter((v) => v !== "signature" || p.kind === "MESSAGE").map((v) => <button key={v} type="button" className="s" title={t(VAR_HELP[v] ?? v)} onClick={() => insert(v)}>{`{{${v}}}`}</button>)}</div></div>
      {bad.length > 0 && <p className="err" role="alert" id="tpl-bad">{t("Unknown placeholder")}: {bad.map((x) => `{{${x}}}`).join(", ")}</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button type="button" disabled={busy || bad.length > 0} onClick={() => post("save", t("Draft saved."))}>{t("Save draft")}</button><button type="button" disabled={busy || bad.length > 0} onClick={() => post("publish", t("Published. New messages use this text."))} id="tpl-publish">{t("Publish")}</button>
        {p.kind === "MESSAGE" && p.canTest && <button type="button" className="s" disabled={busy || bad.length > 0} onClick={() => post("test", t("Test sent to"))}>{t("Send a test to me")}</button>}
        {p.kind === "LETTER" && <><a href="/api/templates/letter-preview?draft=1" target="_blank" rel="noreferrer">{t("Preview letter (saved draft)")}</a></>}
        {(live || p.version > 0 || dirty) && <button type="button" className="s" disabled={busy} onClick={() => { if (confirm(t("Go back to the built-in text? Your draft and published text will be removed."))) post("reset", t("Back to the built-in text.")); }}>{t("Use built-in text")}</button>}</div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "" : "err"} id="tpl-msg">{msg.text}</p>}</div>
    <div className="panel" id="tpl-preview"><h2 style={{ marginTop: 0 }}>{t("Preview with sample details")}</h2>{p.kind === "MESSAGE" && <p><b>{render(subject, p.sample)}</b></p>}<pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", margin: 0 }}>{render(body, p.sample)}</pre></div>
  </div>);
}
