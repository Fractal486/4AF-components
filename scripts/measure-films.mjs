// Record the visible sheet's [x, y, width, height] on the exact frame held after playback.
// Run by pnpm films:build, or separately with node scripts/measure-films.mjs.
import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FILM_WIDTH as W, FILM_HEIGHT as H } from "../lib/film-size.ts";

const dir = "public/drawings";
const INK = 225;
const boxes = {};
function closingBorder(file) {
  const frame = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-sseof", "-0.1", "-i", path.join(dir, file), "-vf", "reverse",
    "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "pipe:"], { maxBuffer: W * H * 4 });
  if (frame.length !== W * H) throw new Error(`Expected a ${W}x${H} final frame for ${file}`);
  // A row or column counts once it holds a few dark pixels, so compression noise is ignored.
  const cols = new Uint32Array(W), rows = new Uint32Array(H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (frame[y * W + x] < INK) { cols[x]++; rows[y]++; }
  const first = (a) => a.findIndex((n) => n > 3);
  const last = (a) => a.length - 1 - [...a].reverse().findIndex((n) => n > 3);
  const x = first(cols), y = first(rows);
  if (x < 0 || y < 0) throw new Error(`Missing sheet border in ${file}`);
  return [x, y, last(cols) - x + 1, last(rows) - y + 1];
}

for (const file of readdirSync(dir).filter((f) => f.endsWith("-motion.mp4")).sort()) {
  boxes[file.replace("-motion.mp4", "")] = closingBorder(file);
}
writeFileSync("content/drawings/films.json", `${JSON.stringify(boxes, null, 2)}\n`);
console.log(`Measured ${Object.keys(boxes).length} films.`);
