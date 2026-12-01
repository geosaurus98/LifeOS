// Generates the PWA icons. Run with: node scripts/make-icons.mjs
// Requires Playwright with a Chromium build (set PW_CHROMIUM_PATH if needed).
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
const svg = (size, pad) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#3b5bdb"/>
  <g transform="translate(256 256) scale(${1 - pad}) translate(-256 -256)" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round">
    <path d="M170 120v230h170"/>
    <circle cx="340" cy="170" r="34" fill="#fff" stroke="none"/>
  </g>
</svg>`;

const targets = [
  ["icon-192.png", 192, 0.0],
  ["icon-512.png", 512, 0.0],
  ["icon-maskable-512.png", 512, 0.2],
  ["apple-touch-icon.png", 180, 0.0],
];

await mkdir("public/icons", { recursive: true });
const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
const page = await browser.newPage();
for (const [file, size, pad] of targets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg(size, pad)}</body>`);
  await page.screenshot({ path: `public/icons/${file}`, omitBackground: false });
}
await browser.close();
console.log("icons written");
