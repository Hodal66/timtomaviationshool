import { describe, it, expect } from "vitest";
import { DEFAULTS, SAMPLE, render, placeholders, validate, defOf } from "@/lib/templates";
import { COPY, baseVars } from "@/lib/notify";

const a = { id: "x", fullName: "Aline Uwase", email: "a@b.c", phone: null, reference: "TAS-2611-ABCDE", programme: { name: "Personnel Licensing" }, intake: { label: "January 2027" }, branch: { name: "Kigali" }, session: "WEEKDAY" };
describe("message templates (SYS-04)", () => {
  it("every built-in default renders exactly what the code sends today", () => {
    const send: Record<string, ReturnType<typeof COPY.submitted>> = { submitted: COPY.submitted(a), doc_missing: COPY.docMissing(a, "National ID"), invoice: COPY.invoice(a, "INV-TAS-2611-ABCDE", "Registration fee", 50000), paid: COPY.paid(a, "INV-TAS-2611-ABCDE"), placement: COPY.placement(a) };
    for (const s of ["documents_verified", "registration_paid", "admitted", "enrolled", "rejected"]) send[`status_${s}`] = COPY.status(a, s.toUpperCase());
    for (const d of DEFAULTS.filter((x) => x.kind === "MESSAGE")) { const m = send[d.key]; expect(m, d.key).toBeTruthy(); const v = { ...baseVars(a as never), ...(m.vars ?? {}) }; expect(render(d.subject!, v), d.key).toBe(m.subject); expect(render(d.body, v), d.key).toBe(m.text); expect(m.template).toBe(d.key); }
  });
  it("renders placeholders and leaves unknown ones as written", () => { expect(render("Hi {{name}} {{ reference }} {{nope}}", { name: "A", reference: "R" })).toBe("Hi A R {{nope}}"); expect(placeholders("{{a}} {{b}} {{a}}")).toEqual(["a", "b"]); });
  it("validates length, subject, placeholders and HTML", () => {
    const d = defOf("MESSAGE", "paid")!; expect(validate(d, "Payment {{invoiceRef}}", "Hello {{name}}, we received {{invoiceRef}}. Thank you.")).toBeNull();
    expect(validate(d, "Hi", "Hello {{name}}, we received it. Thank you.")).toMatch(/subject/i); expect(validate(d, "Payment ok", "short")).toMatch(/short/); expect(validate(d, "Payment ok", "x".repeat(4001))).toMatch(/long/);
    expect(validate(d, "Payment ok", "Hello {{name}} {{secret}} {{kind}} thanks a lot")).toMatch(/Unknown placeholders: \{\{secret\}\}, \{\{kind\}\}/); expect(validate(d, "Payment ok", "Hello <script>alert(1)</script> thanks a lot")).toMatch(/plain text/); expect(validate(d, "Two\nlines", "Hello {{name}} thanks a lot ok")).toMatch(/one line/);
    expect(validate(defOf("LETTER", "intro")!, null, "Dear {{fullName}}, we are glad to welcome you to {{school}}.")).toBeNull();
  });
  it("sample data covers every placeholder a template may use", () => { for (const d of DEFAULTS) for (const v of d.vars) expect(SAMPLE[v], `${d.key}:${v}`).toBeTruthy(); });
});
