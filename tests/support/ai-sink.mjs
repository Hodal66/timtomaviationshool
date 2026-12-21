// A stand-in for the Anthropic API, so the AI features are tested end to end with no real key and no cost.
// It keeps the last request body so tests can prove what was (and was not) sent.
import http from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
export function startAiSink(port, lastFile) {
  mkdirSync("tests/.tmp", { recursive: true });
  http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.method !== "POST" || !req.url.includes("/v1/messages")) { res.writeHead(404).end("{}"); return; }
      writeFileSync(lastFile, body);
      let text = "OK";
      try { const j = JSON.parse(body); const sys = JSON.stringify(j.system ?? ""); text = sys.includes("course advisor") ? "Try Personnel Licensing: /courses/personnel-licensing" : sys.includes("draft replies") ? "Dear [name], thank you for asking. Admissions team" : "Applications are steady. Needs attention: unpaid invoices."; } catch { /* keep default */ }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 120, output_tokens: 40 } }));
    });
  }).listen(port, "127.0.0.1");
}
