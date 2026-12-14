// pnpm films:build [slug ...] regenerates the public previews from the Git LFS masters.
import { execFile } from "node:child_process";
import { mkdtemp, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { FILM_HEIGHT, FILM_WIDTH } from "../lib/film-size.ts";

const run = promisify(execFile);
const masters = "masters/drawings";
const previews = "public/drawings";
const available = (await readdir(masters)).filter((file) => file.endsWith("-motion.mp4")).sort();
const slugs = [...new Set(process.argv.slice(2))];
const files = slugs.length ? slugs.map((slug) => `${slug}-motion.mp4`) : available;
if (!files.length) throw new Error("No drawing masters found.");
for (const file of files) {
  if (!available.includes(file)) throw new Error(`Unknown drawing master: ${file}`);
  if ((await stat(path.join(masters, file))).size < 1024) {
    throw new Error(`Missing master for ${file}. Run git lfs pull --include="masters/drawings/${file}" --exclude="" before encoding.`);
  }
}

// Replace a preview only after ffmpeg has finished writing the entire film.
async function encode(file) {
  const temp = await mkdtemp(path.join(previews, ".encode-"));
  const output = path.join(temp, file);
  try {
    await run("ffmpeg", [
      "-nostdin", "-loglevel", "error", "-xerror", "-threads", "3", "-i", path.join(masters, file),
      "-an", "-vf", `scale=${FILM_WIDTH}:${FILM_HEIGHT}:flags=lanczos`,
      "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-threads", "3",
      "-pix_fmt", "yuv420p", "-movflags", "+faststart", output,
    ]);
    await rename(output, path.join(previews, file));
    console.log(`Encoded ${file}`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

for (let i = 0; i < files.length; i += 3) {
  await Promise.all(files.slice(i, i + 3).map(encode));
}

await import("./measure-films.mjs");
