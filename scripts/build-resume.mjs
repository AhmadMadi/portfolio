// Renders resume.html to "public/Ahmad Madi - Resume.pdf" via headless Chrome.
// Waits for network idle so the Google fonts embed into the PDF.
//
// Usage: node scripts/build-resume.mjs
import puppeteer from "puppeteer-core";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME =
  process.env.CHROME_BIN ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const page = await browser.newPage();
await page.goto("file://" + resolve(root, "resume.html"), {
  waitUntil: "networkidle0",
});
await page.pdf({
  path: resolve(root, "public/Ahmad Madi - Resume.pdf"),
  format: "A4",
  printBackground: true,
  margin: { top: 0, right: 0, bottom: 0, left: 0 },
});
await browser.close();
console.log('written: public/Ahmad Madi - Resume.pdf');
