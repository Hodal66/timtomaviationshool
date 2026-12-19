"use client";
import { useState } from "react";
import { useT } from "@/lib/i18n/client";

/** A draft the person must read and edit. Nothing is sent from here: they copy it into their own email or WhatsApp. */
function Box({ title, text, setText, onClose }: { title: string; text: string; setText?: (v: string) => void; onClose: () => void }) {
  const t = useT(); const [copied, setCopied] = useState(false);
  return (<div className="panel" role="region" aria-label={title} style={{ marginTop: 8, display: "grid", gap: 8, maxWidth: 520, whiteSpace: "normal" }}>
    <b>{title}</b><small style={{ color: "var(--muted)" }}>{t("Written by AI. Check every detail before you use it. It has not been sent.")}</small>
    <textarea value={text} onChange={(e) => setText?.(e.target.value)} readOnly={!setText} rows={9} aria-label={title} />
    <div style={{ display: "flex", gap: 8 }}><button className="p s" onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { /* ignore */ } }}>{copied ? t("Copied") : t("Copy")}</button><button className="s" onClick={onClose}>{t("Close")}</button></div>
  </div>);
}

export function DraftReply({ id }: { id: string }) {
  const t = useT(); const [busy, setBusy] = useState(false); const [text, setText] = useState<string | null>(null); const [err, setErr] = useState("");
  async function go() {
    setBusy(true); setErr("");
    const r = await fetch("/api/ai/enquiry-draft", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    const b = r ? await r.json().catch(() => ({})) : {}; setBusy(false);
    if (r?.ok && b.draft) setText(b.draft); else setErr(b.error ?? t("Something went wrong. Try again."));
  }
  return (<div style={{ marginTop: 6 }}>
    <button className="s" onClick={go} disabled={busy} aria-busy={busy}>{busy ? t("Writing...") : t("Draft a reply with AI")}</button>
    {err && <small className="err" role="alert" style={{ display: "block", whiteSpace: "normal" }}>{err}</small>}
    {text !== null && <Box title={t("Draft reply")} text={text} setText={setText} onClose={() => setText(null)} />}
  </div>);
}

export function ExecSummary() {
  const t = useT(); const [busy, setBusy] = useState(false); const [text, setText] = useState<string | null>(null); const [err, setErr] = useState("");
  async function go() {
    setBusy(true); setErr("");
    const r = await fetch("/api/ai/exec-summary", { method: "POST" }).catch(() => null);
    const b = r ? await r.json().catch(() => ({})) : {}; setBusy(false);
    if (r?.ok && b.summary) setText(b.summary); else setErr(b.error ?? t("Something went wrong. Try again."));
  }
  return (<div className="panel" style={{ marginBottom: 16 }}>
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><b>{t("Summary of the last 30 days")}</b>
      <button className="p s" onClick={go} disabled={busy} aria-busy={busy}>{busy ? t("Writing...") : t("Write a summary with AI")}</button></div>
    {err && <p className="err" role="alert">{err}</p>}
    {text !== null && <Box title={t("Summary")} text={text} onClose={() => setText(null)} />}
  </div>);
}
