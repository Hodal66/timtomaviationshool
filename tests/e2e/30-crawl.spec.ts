import { test, expect, type Page } from "@playwright/test";
import { loginStaff, staff } from "./helpers";

/** FUNC-01: every screen a role can reach loads cleanly, makes no failing requests, and every internal link on it resolves. */
const ROLES = ["ADMIN", "ADMISSIONS", "FINANCE", "ACADEMIC", "MARKETING", "BRANCH_MANAGER", "LECTURER"] as const;
const SKIP_LINK = /^\/(api\/|logout|login)|\.(pdf|csv|zip|png|jpg)$|\/export/;

async function crawl(page: Page, role: string) {
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) problems.push(`[console] ${m.text().slice(0, 140)}`); });
  page.on("response", (r) => { const u = new URL(r.url()); if (u.origin === new URL(page.url() === "about:blank" ? r.url() : page.url()).origin && r.status() >= 400 && !/\/_next\/|favicon/.test(u.pathname) && ![401, 403, 404].includes(r.status()) ) problems.push(`[${r.status()}] ${u.pathname}`); });
  await loginStaff(page, await staff(role as never));
  const nav = await page.locator(".ds-nav a").evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).getAttribute("href")!));
  const seen = new Set<string>();
  for (const href of nav) {
    const res = await page.goto(href, { waitUntil: "networkidle" });
    if ((res?.status() ?? 0) >= 400) problems.push(`[${res?.status()}] nav ${href}`);
    const body = await page.locator("body").innerText();
    if (/Application error|Internal Server Error|Unhandled|Something went wrong/i.test(body)) problems.push(`[error text] ${href}`);
    if (/\bundefined\b|\[object Object\]|NaN/.test(await page.locator("main").innerText())) problems.push(`[bad value] ${href}: ${(await page.locator("main").innerText()).match(/.{0,30}(undefined|\[object Object\]|NaN).{0,30}/)?.[0]}`);
    const links = await page.locator("main a[href]").evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).getAttribute("href")!).filter((h) => h.startsWith("/") && !h.startsWith("//")));
    for (const l of [...new Set(links)].slice(0, 40)) {
      const path = l.split("#")[0]; if (!path || seen.has(path) || SKIP_LINK.test(path)) continue; seen.add(path);
      const r = await page.request.get(path, { maxRedirects: 3 }); if (r.status() >= 400) problems.push(`[${r.status()}] link ${l} (on ${href})`);
    }
    // the page must not be empty of purpose
    if ((await page.locator("main h1, main h2").count()) === 0) problems.push(`[no heading] ${href}`);
  }
  return { nav, problems };
}

for (const role of ROLES) {
  test(`FUNC crawl: ${role} screens load cleanly and links resolve`, async ({ page }, info) => {
    const { nav, problems } = await crawl(page, role);
    info.annotations.push({ type: "screens", description: nav.join(" ") });
    console.log(`CRAWL ${role}: ${nav.length} screens; problems: ${problems.length ? "\n  " + problems.join("\n  ") : "none"}`);
    expect(problems).toEqual([]);
  });
}
