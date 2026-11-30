#!/usr/bin/env node
// Render a dimensional-drawing motion scene to MP4 without Claude.
// Playwright (Chromium) draws each frame as a pure function of time,
// ffmpeg encodes the frames. No Remotion, no license needed.
//
// usage:
//   node render.mjs --scene ../../templates/scene-dialog.js --css ../../templates/base.css \
//                   --out dialog.mp4 [--duration 11] [--fps 60] [--width 1920] [--height 1080] \
//                   [--bg #ffffff] [--id drawing] [--still 10.5 --out frame.png]

import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function args() {
  const a = process.argv.slice(2), o = {};
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) continue;
    const k = a[i].slice(2), v = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true;
    o[k] = v;
  }
  return o;
}

const o = args();
if (Boolean(o.scene) === Boolean(o.url)) {
  console.error('supply --scene <file.js> or --url <served motion HTML>');
  process.exit(1);
}
const W = +(o.width || 1920), H = +(o.height || 1080);
const FPS = +(o.fps || 60), DUR = +(o.duration || 11);
const BG = o.bg || '#ffffff';
const OUT = resolve(o.out || 'out.mp4');
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require('playwright-core')); }

const launch = {};
if (process.env.CHROMIUM_PATH) launch.executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch(launch);
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('pageerror', e => console.error('[scene error]', e.message));

if (o.url) {
  const url = new URL(o.url);
  url.searchParams.set('render', '');
  await page.goto(url.href, { waitUntil: 'load' });
} else {
  const sceneJs = readFileSync(resolve(o.scene), 'utf8');
  const sceneCss = o.css ? readFileSync(resolve(o.css), 'utf8') : '';
  const html = readFileSync(resolve(here, 'player.html'), 'utf8')
    .replace('/*__CSS__*/', () => sceneCss)
    .replace('/*__JS__*/', () => sceneJs.replace(/<\/script/gi, '<\\/script'))
    .replace('<script>\n  const cfg', () =>
      `<script>window.__CFG__=${JSON.stringify({ w: W, h: H, bg: BG, scene: o.id || null })};</script>\n<script>\n  const cfg`);
  await page.setContent(html, { waitUntil: 'load' });
}
await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 15000 });
await page.evaluate(() => document.fonts && document.fonts.ready);
if (o.url) {
  // The scene animates in its native coordinate system. Fit that complete stage in the export.
  await page.locator('#stage').evaluate((stage, { width, height }) => {
    const scale = Math.min(width / stage.offsetWidth, height / stage.offsetHeight);
    stage.style.left = `${(width - stage.offsetWidth * scale) / 2}px`;
    stage.style.top = `${(height - stage.offsetHeight * scale) / 2}px`;
    stage.style.transformOrigin = '0 0';
    stage.style.transform = `scale(${scale})`;
  }, { width: W, height: H });
}

const shot = () => page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: W, height: H } });

mkdirSync(dirname(OUT), { recursive: true });
if (o.still !== undefined) {
  await page.evaluate(t => window.R(t), +o.still);
  const buf = await shot();
  writeFileSync(OUT, buf);
  console.log('still →', OUT);
  await browser.close();
  process.exit(0);
}

const staging = mkdtempSync(resolve(dirname(OUT), '.film-'));
const encoded = resolve(staging, 'film.mp4');
const ffmpeg = spawn(o.ffmpeg || 'ffmpeg', [
  '-y', '-loglevel', 'error',
  '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', String(o.crf || 16), '-preset', 'medium',
  '-movflags', '+faststart', encoded,
], { stdio: ['pipe', 'inherit', 'inherit'] });
const N = Math.round(DUR * FPS);
const t0 = Date.now();
async function* frames() {
  for (let i = 0; i < N; i++) {
    await page.evaluate(t => window.R(t), i / FPS);
    yield await shot();
    if (i % FPS === 0) process.stdout.write(`\rframe ${i}/${N}`);
  }
}
try {
  const [[status]] = await Promise.all([once(ffmpeg, 'close'), pipeline(frames(), ffmpeg.stdin)]);
  if (status !== 0) throw new Error(`ffmpeg failed with exit status ${status}`);
  renameSync(encoded, OUT);
} finally {
  if (ffmpeg.exitCode === null) ffmpeg.kill();
  await browser.close();
  rmSync(staging, { recursive: true, force: true });
}
console.log(`\r${N} frames → ${OUT}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
