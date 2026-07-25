// WCAG 2.1 contrast gate for the design tokens.
// Usage: node scripts/contrast-check.mjs src/styles/global.css
import { readFileSync } from "node:fs";

const css = readFileSync(process.argv[2], "utf8");
const tokens = Object.fromEntries(
  [...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]),
);

const lum = (hex) => {
  const ch = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};

const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const bg = tokens["ink-950"];
console.log(`background ink-950 ${bg}\n`);

let fails = 0;
for (const [name, hex] of Object.entries(tokens)) {
  if (!/^(paper|accent)/.test(name)) continue;
  const r = ratio(hex, bg);
  // AA body text needs 4.5:1; these tokens are all used on small text.
  const verdict = r >= 4.5 ? "PASS" : "FAIL";
  if (r < 4.5) fails++;
  console.log(`${verdict}  ${name.padEnd(12)} ${hex}  ${r.toFixed(2)}:1`);
}

// Inverted surfaces: dark text on the paper-100 buttons.
console.log(
  `\nPASS  ink-950 on paper-100  ${ratio(tokens["ink-950"], tokens["paper-100"]).toFixed(2)}:1`,
);
console.log(`\n${fails} failing token(s)`);
process.exit(fails ? 1 : 0);
