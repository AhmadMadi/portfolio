// UI/a11y audit: axe-core (WCAG A/AA + best-practice) on every route,
// focus-ring walk, mobile horizontal-overflow and touch-target checks.
//
// Requires a running site:   npm run dev
// Usage:                     node scripts/audit.mjs
//   BASE_URL / CHROME_BIN override the defaults below.
import puppeteer from "puppeteer-core";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const BASE = process.env.BASE_URL ?? "http://localhost:4321";
const CHROME =
  process.env.CHROME_BIN ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ROUTES = ["/", "/about", "/work", "/work/washmen", "/work/simmra", "/work/morse-dojo", "/skills", "/contact", "/404"];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const page = await browser.newPage();
let failed = 0;

console.log("== AXE (1440x900) ==");
await page.setViewport({ width: 1440, height: 900 });
for (const r of ROUTES) {
  await page.goto(BASE + r, { waitUntil: "networkidle0" });
  await page.evaluate(AXE);
  const res = await page.evaluate(async () => {
    const out = await axe.run(document, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"],
    });
    return out.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.length,
      sample: v.nodes[0]?.target?.join(" "),
    }));
  });
  if (!res.length) console.log(`${r}  clean`);
  else {
    failed += res.length;
    for (const v of res) console.log(`${r}  [${v.impact}] ${v.id} ×${v.nodes}  e.g. ${v.sample}`);
  }
}

console.log("\n== FOCUS RING (first 8 tab stops on /) ==");
await page.goto(BASE + "/", { waitUntil: "networkidle0" });
for (let i = 0; i < 8; i++) {
  await page.keyboard.press("Tab");
  const info = await page.evaluate(() => {
    const el = document.activeElement;
    const s = getComputedStyle(el);
    return {
      tag: el.tagName,
      text: (el.textContent || el.ariaLabel || "").trim().slice(0, 24),
      ring: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0,
    };
  });
  if (!info.ring) failed++;
  console.log(`  ${i + 1}. ${info.tag} "${info.text}" ring=${info.ring ? "yes" : "NO"}`);
}

console.log("\n== MOBILE 375x812: h-overflow + touch targets < 40px ==");
await page.setViewport({ width: 375, height: 812 });
for (const r of ROUTES) {
  await page.goto(BASE + r, { waitUntil: "networkidle0" });
  const m = await page.evaluate(() => {
    const hOver = document.documentElement.scrollWidth > window.innerWidth + 1;
    const small = [...document.querySelectorAll("a, button")]
      .map((el) => {
        const b = el.getBoundingClientRect();
        return {
          t: (el.textContent || el.ariaLabel || "").trim().slice(0, 20),
          w: Math.round(b.width),
          h: Math.round(b.height),
        };
      })
      .filter((x) => x.h > 0 && x.h < 40);
    return { hOver, small };
  });
  if (m.hOver) failed++;
  failed += m.small.length;
  const smalls = m.small.map((s) => `"${s.t}"(${s.w}x${s.h})`).join(" ");
  console.log(`${r}  hOverflow=${m.hOver ? "YES" : "no"}  small: ${smalls || "none"}`);
}

await browser.close();
console.log(`\n${failed} finding(s)`);
process.exit(failed ? 1 : 0);
