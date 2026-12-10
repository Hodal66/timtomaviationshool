import { getSession } from "@/lib/session";
import { can } from "@/lib/perm";
import { limited } from "@/lib/ratelimit";
import { previewImport, commitImport, TEMPLATE_CSV, MAX_BYTES } from "@/lib/import";
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { "cache-control": "private, no-store" } });
/** SYS-05: the CSV template. */
export async function GET() {
  const s = await getSession(); if (!s || !can.dataImport(s.role)) return new Response("Forbidden", { status: 403 });
  return new Response(TEMPLATE_CSV, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="applicants-template.csv"', "cache-control": "no-store" } });
}
/** Check a file, or save it once it passes. Administrator only. The same file text is checked again at saving time. */
export async function POST(req: Request) {
  const s = await getSession(); if (!s || !can.dataImport(s.role)) return json({ error: "Not allowed." }, 403);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 4096) return json({ error: "The file is too large (2 MB at most)." }, 413);
  if (limited(`import:${s.uid}`, 20, 10 * 60e3)) return json({ error: "Too many attempts. Wait a few minutes." }, 429);
  const b = await req.json().catch(() => null); const csv = typeof b?.csv === "string" ? b.csv : ""; const name = String(b?.fileName ?? "import.csv").replace(/[^\w .-]/g, "").slice(0, 80) || "import.csv";
  if (b?.action === "preview") { const p = await previewImport(csv); return json({ ok: p.ok, total: p.total, valid: p.rows.length, errors: p.errors, byProgramme: p.byProgramme, hash: p.hash }); }
  if (b?.action === "commit") { if (b.hash && typeof b.hash === "string") { const p = await previewImport(csv); if (p.hash !== b.hash) return json({ error: "The file changed since it was checked. Check it again." }, 409); }
    const r = await commitImport({ uid: s.uid, name: s.name, role: s.role }, csv, name); if (typeof r === "string") return json({ error: r }, 400); return json({ ok: true, created: r.created }); }
  return json({ error: "Unknown action." }, 400);
}
