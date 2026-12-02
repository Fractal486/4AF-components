// Captures the sharing image: `/og-preview` (the landing hero's title and arch at 1200 x 630)
// at 2x, written over `app/opengraph-image.png`. Run it with `pnpm dev` going, or pass the
// address of another server; set CHROME_PATH to use a browser other than Chrome.
import { chromium } from "playwright-core";
import path from "node:path";

const origin = process.argv[2] ?? "http://localhost:3000";
const out = path.resolve(import.meta.dirname, "../app/opengraph-image.png");

const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: "chrome" });

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, colorScheme: "dark" });
  await page.goto(new URL("/og-preview", origin).href, { waitUntil: "networkidle" });
  // The dev server's badge isn't part of the page.
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  // The arch's intro rises and brightens over a couple of seconds; let it settle.
  await page.waitForTimeout(5000);
  await page.screenshot({ path: out });
  console.log(`wrote ${path.relative(process.cwd(), out)}`);
} finally {
  await browser.close();
}
