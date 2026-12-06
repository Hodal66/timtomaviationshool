import { describe, it, expect } from "vitest";
import { parseSiteUrl, DEFAULT_SITE_URL } from "@/lib/site";
import { smtpOptions } from "@/lib/smtp";

describe("site address (a typo must never break a build)", () => {
  it("accepts web addresses and keeps only the origin", () => { expect(parseSiteUrl("https://timtomaviationshool.vercel.app")).toBe("https://timtomaviationshool.vercel.app"); expect(parseSiteUrl(" https://www.example.rw/ ")).toBe("https://www.example.rw"); expect(parseSiteUrl("https://example.rw/apply?x=1")).toBe("https://example.rw"); expect(parseSiteUrl("http://localhost:3100")).toBe("http://localhost:3100"); });
  it("falls back to the default for anything else, including an email address", () => { for (const bad of ["timtomaviationschool@gmail.com", "", "   ", "not a url", "ftp://example.rw", "javascript:alert(1)", "example.rw", null, undefined]) expect(parseSiteUrl(bad as never), String(bad)).toBe(DEFAULT_SITE_URL); });
});
describe("email connection settings", () => {
  const from = "school@example.rw";
  it("Gmail by default: port 465, encrypted from the start", () => { const o = smtpOptions({ SMTP_PASS: "p" }, from); expect([o.host, o.port, o.secure]).toEqual(["smtp.gmail.com", 465, true]); expect(o).not.toHaveProperty("ignoreTLS"); expect(o).not.toHaveProperty("requireTLS"); expect(o.auth).toEqual({ user: from, pass: "p" }); });
  it("a provider on port 587 must upgrade to TLS (the old code switched encryption off here)", () => { const o = smtpOptions({ SMTP_HOST: "smtp.provider.example", SMTP_PORT: "587", SMTP_USER: " apikey ", SMTP_PASS: "p" }, from); expect([o.secure, (o as { requireTLS?: boolean }).requireTLS]).toEqual([false, true]); expect(o).not.toHaveProperty("ignoreTLS"); expect(o.auth.user).toBe("apikey"); });
  it("a provider on port 465 with SMTP_SECURE=true is encrypted from the start", () => { const o = smtpOptions({ SMTP_HOST: "smtp.provider.example", SMTP_PORT: "465", SMTP_SECURE: "true" }, from); expect(o.secure).toBe(true); expect(o).not.toHaveProperty("ignoreTLS"); });
  it("only the local test mail sink may skip encryption", () => { for (const host of ["127.0.0.1", "localhost"]) { const o = smtpOptions({ SMTP_HOST: host, SMTP_PORT: "2526", SMTP_SECURE: "false" }, from); expect((o as { ignoreTLS?: boolean }).ignoreTLS).toBe(true); } const remote = smtpOptions({ SMTP_HOST: "mail.example.rw", SMTP_PORT: "2526", SMTP_SECURE: "false" }, from); expect(remote).not.toHaveProperty("ignoreTLS"); });
});
