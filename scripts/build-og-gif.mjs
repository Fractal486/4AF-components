// Records the sharing image's entrance: `/og-preview` (the landing hero's title and arch at
// 1200 x 630) from the moment its entrance starts, written to the Downloads folder as `og.gif`,
// or `og-ascii-ring.gif` for `--sky ascii --palette ring`. Run it with `pnpm dev` going, or pass
// the address of another server; set CHROME_PATH to use a browser other than Chrome. Needs ffmpeg
// on the PATH.
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const { values: query, positionals } = parseArgs({
  allowPositionals: true,
  options: { sky: { type: "string" }, palette: { type: "string" } },
});
const origin = positionals[0] ?? "http://localhost:3000";
const name = ["og", query.sky, query.palette].filter(Boolean).join("-");
const out = path.join(homedir(), "Downloads", `${name}.gif`);
/** Seconds recorded after the entrance starts: the sky's 2.4s intro, then a beat at rest before it loops. */
const LENGTH = 5;
const FPS = 30;
const WIDTH = 1200;
const HEIGHT = 630;

const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: "chrome" });
const frames = mkdtempSync(path.join(tmpdir(), "og-gif-"));

try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, colorScheme: "dark" });
  const url = new URL("/og-preview", origin);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  // A first visit compiles the page on the dev server, so the recorded one loads at full speed.
  await page.goto(url.href, { waitUntil: "networkidle" });

  // The dev server's badge isn't part of the page; RevealGate marks the root when the entrance
  // starts, and that moment opens the recording.
  await page.addInitScript(() => {
    const hide = () => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal{display:none!important}";
      document.head.append(style);
    };
    if (document.head) hide();
    else document.addEventListener("DOMContentLoaded", hide, { once: true });
    // Checked each frame: the gate sets the attribute in a frame callback, so the first frame
    // that sees it is the entrance's first.
    const watch = () => {
      if (document.documentElement.hasAttribute("data-landing-ready")) window.__ogStart = Date.now() / 1000;
      else requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });

  const captured = [];
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    captured.push({ data, time: metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "png", maxWidth: WIDTH, maxHeight: HEIGHT, everyNthFrame: 1 });
  await page.goto(url.href, { waitUntil: "load" });
  await page.waitForFunction(() => window.__ogStart !== undefined);
  const start = await page.evaluate(() => window.__ogStart);
  await page.waitForTimeout(LENGTH * 1000 + 500);
  await cdp.send("Page.stopScreencast");

  // The screencast sends a frame only when the page repaints, so each step holds the latest
  // frame at or before it; the first step shows the frame on screen when the entrance starts.
  const list = [];
  let next = 0;
  for (let step = 0; step < LENGTH * FPS; step++) {
    const at = start + step / FPS;
    while (next + 1 < captured.length && captured[next + 1].time <= at) next++;
    list.push(next);
  }
  const used = [...new Set(list)];
  for (const index of used) writeFileSync(path.join(frames, `${index}.png`), Buffer.from(captured[index].data, "base64"));
  const concat = list.map((index) => `file '${path.join(frames, `${index}.png`).replaceAll("\\", "/")}'\nduration ${1 / FPS}`).join("\n");
  writeFileSync(path.join(frames, "list.txt"), `${concat}\nfile '${path.join(frames, `${list.at(-1)}.png`).replaceAll("\\", "/")}'\n`);

  // One palette for the whole clip, built from its frames, then dithered against it.
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(frames, "list.txt"),
    "-filter_complex", `fps=${FPS},split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a`,
    "-loop", "0", out,
  ], { stdio: "inherit" });
  console.log(`wrote ${out} from ${used.length} frames`);
} finally {
  await browser.close();
  rmSync(frames, { recursive: true, force: true });
}
