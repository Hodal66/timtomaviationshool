import { describe, expect, it } from "vitest";
import { scrub, actorKey, featureOn } from "@/lib/ai";

describe("AI gateway (AI-01)", () => {
  it("removes emails, phone numbers and long numbers before anything is sent", () => {
    const out = scrub("Call me on +250 788 100 200 or aline@example.com, id 1199880012345678");
    expect(out).not.toMatch(/aline|example\.com|788|1199880012345678/);
    expect(out).toContain("[email]"); expect(out).toContain("[number]");
  });
  it("keeps ordinary words and short numbers", () => expect(scrub("I want a 6 month course in cabin crew")).toBe("I want a 6 month course in cabin crew"));
  it("actor keys are stable and do not contain the address", () => {
    expect(actorKey("ip", "10.0.0.1")).toBe(actorKey("ip", "10.0.0.1"));
    expect(actorKey("ip", "10.0.0.1")).not.toContain("10.0.0.1"); expect(actorKey("ip", "10.0.0.1")).not.toBe(actorKey("ip", "10.0.0.2"));
  });
  it("is off unless switched on and a key is set", () => {
    const k = process.env.ANTHROPIC_API_KEY, e = process.env.AI_ENABLED; delete process.env.ANTHROPIC_API_KEY; process.env.AI_ENABLED = "1";
    expect(featureOn("advisor")).toBe(false);
    process.env.ANTHROPIC_API_KEY = "x"; delete process.env.AI_ENABLED; expect(featureOn("advisor")).toBe(false);
    process.env.AI_ENABLED = "1"; expect(featureOn("advisor")).toBe(true);
    process.env.AI_FEATURES = "exec_summary"; expect(featureOn("advisor")).toBe(false); expect(featureOn("exec_summary")).toBe(true); delete process.env.AI_FEATURES;
    if (k === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = k; if (e === undefined) delete process.env.AI_ENABLED; else process.env.AI_ENABLED = e;
  });
});
