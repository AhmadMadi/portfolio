// Browser regression checks: project-window takeover, flow navigation,
// keyboard nav, and per-route scrollability.
//
// Requires a running site:   npm run dev   (or preview on the same port)
// Usage:                     node scripts/flow-check.mjs
//   BASE_URL / CHROME_BIN override the defaults below.
import puppeteer from "puppeteer-core";

const BASE = process.env.BASE_URL ?? "http://localhost:4321";
const CHROME =
  process.env.CHROME_BIN ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--window-size=1440,900"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });
const settle = () => new Promise((r) => setTimeout(r, 800));
const path = () => new URL(page.url()).pathname;

// --- The window takeover ------------------------------------------------
await page.goto(`${BASE}/work`, { waitUntil: "networkidle0" });
await page.click('a[href="/work/washmen"]');
await settle();
check("card opens the project window", path() === "/work/washmen", path());

// Chrome is deliberately gone while a window is open.
const chrome = await page.evaluate(() => ({
  navLinks: document.querySelectorAll("a[data-nav]").length,
  siteLogo: document.querySelectorAll('a[aria-label*="home"]').length,
  flowBtns: document.querySelectorAll("a[data-flow]").length,
}));
check(
  "site header / nav / Back-Next absent in window",
  chrome.navLinks === 0 && chrome.flowBtns === 0 && chrome.siteLogo === 0,
  JSON.stringify(chrome),
);

// The close button must actually receive the click (catches a stuck overlay).
const closeHit = await page.evaluate(() => {
  const btn = document.querySelector('a[aria-label="Close project"]');
  if (!btn) return { reachable: false, got: "missing" };
  const r = btn.getBoundingClientRect();
  const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return { reachable: btn.contains(top) || top === btn, got: top?.tagName };
});
check("close button is not covered", closeHit.reachable, JSON.stringify(closeHit));

await page.click('a[aria-label="Close project"]');
await settle();
check("✕ returns to Work", path() === "/work", path());

await page.goto(`${BASE}/work/simmra`, { waitUntil: "networkidle0" });
await page.keyboard.press("Escape");
await settle();
check("Esc closes the window", path() === "/work", path());

// --- The flow still works ----------------------------------------------
await page.evaluate(() =>
  [...document.querySelectorAll("header a")]
    .find((a) => a.textContent.trim() === "Skills")
    .click(),
);
await settle();
check("header nav works on flow pages", path() === "/skills", path());

await page.click('a[data-flow="back"]');
await settle();
check("footer Back works on flow pages", path() === "/work", path());

await page.keyboard.press("ArrowRight");
await settle();
check("ArrowRight advances on flow pages", path() === "/skills", path());

await page.keyboard.press("Escape");
await settle();
check("Esc is inert on flow pages", path() === "/skills", path());

// --- Scrolling ----------------------------------------------------------
for (const p of ["", "about", "work", "work/washmen", "work/simmra", "work/morse-dojo", "skills", "contact"]) {
  await page.goto(`${BASE}/${p}`, { waitUntil: "networkidle0" });
  const m = await page.evaluate(() => {
    window.scrollTo({ top: 99999, behavior: "instant" });
    const after = window.scrollY;
    window.scrollTo({ top: 0, behavior: "instant" });
    return {
      overflows: document.documentElement.scrollHeight > window.innerHeight + 2,
      scrolled: after > 0,
      clipped: getComputedStyle(document.body).overflow.includes("hidden"),
    };
  });
  check(`/${p} scrollable when needed`, !m.clipped && (!m.overflows || m.scrolled), JSON.stringify(m));
}

await browser.close();

let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.ok ? "" : "  " + r.detail}`);
}
console.log(`\n${failed} failing`);
process.exit(failed ? 1 : 0);
