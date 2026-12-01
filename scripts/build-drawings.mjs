// Renders each dimensional drawing sheet (`public/drawings/<slug>.html`) to a themed SVG at
// `content/drawings/<slug>.svg`, which the component's docs page inlines above its MDX.
//
// The sheets draw their SVG from a script and colour it with fixed greys. Running the script in
// jsdom captures the finished drawing; every grey is then rewritten as a mix of the site's
// foreground and background, so the drawing inverts with the theme. The sheet's title block and
// page chrome are left out: the docs page already carries the title.
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";

const root = path.resolve(import.meta.dirname, "..");

/** `#rgb` / `#rrggbb` → an ink/paper mix with the same lightness against #111 ink. */
function themedColor(hex) {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const value = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const ink = Math.round(Math.min(100, Math.max(0, ((255 - value) / (255 - 0x11)) * 100)));
  if (ink >= 100) return "var(--dw-ink)";
  if (ink <= 0) return "var(--dw-paper)";
  return `color-mix(in oklab, var(--dw-ink) ${ink}%, var(--dw-paper))`;
}

// A paint server can have a hex-looking id, e.g. url(#abc). Only theme actual colors.
const themeColors = (css) => css.replace(/url\([^)]*\)|#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi,
  (value) => value.startsWith("#") ? themedColor(value) : value);

const penProperties = ["stroke-width", "stroke-dasharray", "stroke-dashoffset"];
const penAttributes = [...penProperties, "vector-effect"];

// A non-scaling SVG pen ignores both its local projection and the outer viewBox scale.
// Express its lengths in terms of the displayed sheet width. The SVG renderer can then
// keep each dash the same length along a skewed, rotated or anisotropically scaled contour.
function sheetPenLength(value) {
  const length = (number) => `calc(${number} * var(--dw-sheet-unit))`;
  if (/^[\d.,+\s-]+$/.test(value)) return value.replace(/[+-]?(?:\d*\.)?\d+/g, length);
  return value.replace(/([+-]?(?:\d*\.)?\d+)px\b/g, (_, number) => length(number));
}

function fitProjectedPens(svg, rules) {
  const declarations = new WeakMap();
  function penFor(el) {
    if (declarations.has(el)) return declarations.get(el);
    const parent = el === svg ? null : penFor(el.parentElement);
    const pen = { "stroke-width": "1", ...parent, "vector-effect": "none" };
    // Presentation attributes precede author rules, then inline styles. The three
    // pen lengths inherit. vector-effect applies only to the element declaring it.
    for (const key of penAttributes) {
      if (el.hasAttribute(key)) pen[key] = el.getAttribute(key);
    }
    for (const rule of rules) {
      if (rule.classes.some((name) => el.classList.contains(name))) Object.assign(pen, rule.paint);
    }
    for (const key of penAttributes) {
      const value = el.style.getPropertyValue(key);
      if (value) pen[key] = value;
    }
    declarations.set(el, pen);
    return pen;
  }

  for (const el of svg.querySelectorAll("path, rect, circle, ellipse, line, polyline, polygon, text, use")) {
    const pen = penFor(el);
    if (pen["vector-effect"] !== "non-scaling-stroke") continue;
    for (const key of penProperties) {
      // pathLength already normalizes dash positions to the length of the projected path.
      if (key !== "stroke-width" && el.hasAttribute("pathLength")) continue;
      if (pen[key] && pen[key] !== "none") el.style.setProperty(key, sheetPenLength(pen[key]));
    }
  }
}

function render(slug, html) {
  const virtualConsole = new VirtualConsole().forwardTo(console, { jsdomErrors: "none" });
  let scriptError;
  virtualConsole.on("jsdomError", (error) => {
    if (error.type === "unhandled-exception") scriptError ??= error;
    else console.error(error);
  });
  const dom = new JSDOM(html, { runScripts: "dangerously", virtualConsole });
  try {
    if (scriptError) throw new Error(`${slug}: drawing script failed`, { cause: scriptError.cause });
    return renderSheet(slug, dom.window.document);
  } finally {
    dom.window.close();
  }
}

function renderSheet(slug, document) {
  const svg = document.querySelector("svg#sheet");
  if (!svg || !svg.childElementCount) throw new Error(`${slug}: no drawn svg#sheet`);

  const used = new Set([...svg.querySelectorAll("[class]")].flatMap((el) => [...el.classList]));
  const scope = `svg[data-drawing="${slug}"]`;
  const rules = [];
  const vars = [];
  const penRules = [];
  // The raw text, not the CSSOM: jsdom drops shorthands such as `font: 400 11px var(--f)`.
  for (const style of document.querySelectorAll("style")) {
    const css = style.textContent.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    for (const [, selectorText, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = selectorText.split(",").map((s) => s.trim());
      if (selectors.length === 1 && selectors[0] === ":root") {
        for (const decl of body.split(";")) {
          const [name, ...value] = decl.split(":");
          if (name?.trim().startsWith("--")) vars.push(`${name.trim()}:${themeColors(value.join(":").trim())}`);
        }
        continue;
      }
      // Only rules for the drawing's own classes; print and narrow-screen rules belong to the page.
      if (!selectors.every((s) => /^\.[\w-]+$/.test(s) && used.has(s.slice(1)))) continue;
      const paint = {};
      for (const [, key, value] of body.matchAll(/(?:^|;)\s*(stroke-width|stroke-dasharray|stroke-dashoffset|vector-effect)\s*:\s*([^;]+)/g)) {
        paint[key] = value.trim();
      }
      if (Object.keys(paint).length) penRules.push({ classes: selectors.map((s) => s.slice(1)), paint });
      rules.push(`${selectors.map((s) => `${scope} ${s}`).join(",")}{${themeColors(body)}}`);
    }
  }
  const [, , width, height] = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const sheetSize = width > 0 && height > 0
    ? `container-type:inline-size;aspect-ratio:${width}/${height};--dw-sheet-unit:calc(100cqw / ${width});`
    : "";
  if (sheetSize) fitProjectedPens(svg, penRules);

  const title = svg.querySelector(":scope > title");
  const label = svg.getAttribute("aria-label")?.trim() || title?.textContent.trim();
  if (!label) throw new Error(`${slug}: svg#sheet needs an accessible name`);
  svg.removeAttribute("id");
  svg.removeAttribute("aria-labelledby");
  svg.setAttribute("data-drawing", slug);
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  title?.remove();

  const style = document.createElement("style");
  style.textContent = [
    `${scope}{${sheetSize}--dw-ink:var(--foreground);--dw-paper:var(--background);${vars.join(";")}}`,
    ...rules,
  ].join("\n");
  svg.prepend(style);
  prefixReferences(svg, slug);
  return `${svg.outerHTML}\n`;
}

function prefixReferences(svg, slug) {
  const ids = new Set();
  for (const el of svg.querySelectorAll("[id]")) {
    if (ids.has(el.id)) throw new Error(`${slug}: duplicate SVG id #${el.id}`);
    ids.add(el.id);
    el.id = `${slug}-${el.id}`;
  }
  function target(id) {
    if (!ids.has(id)) throw new Error(`${slug}: missing SVG target #${id}`);
    return `#${slug}-${id}`;
  }
  function paintUrls(value) {
    return value.replace(/url\(\s*(["']?)#([^\s'")]+)\1\s*\)/gi,
      (_url, _quote, id) => `url(${target(id)})`);
  }
  for (const el of [svg, ...svg.querySelectorAll("*")]) {
    if (el.localName === "style") el.textContent = paintUrls(el.textContent);
    for (const attr of el.attributes) {
      if (attr.localName === "href" && attr.value.startsWith("#")) attr.value = target(attr.value.slice(1));
      else if (/url\(/i.test(attr.value)) attr.value = paintUrls(attr.value);
    }
  }
}

export async function buildDrawings(sourceDir, outDir) {
  const sheets = (await readdir(sourceDir)).filter((name) => name.endsWith(".html") && !name.endsWith("-motion.html"));
  await mkdir(outDir, { recursive: true });
  const staging = await mkdtemp(path.join(outDir, ".drawings-"));
  const generated = new Set();
  try {
    // Finish rendering and writing every replacement before publishing any of them.
    for (const file of sheets) {
      const slug = path.basename(file, ".html");
      const name = `${slug}.svg`;
      const html = await readFile(path.join(sourceDir, file), "utf8");
      await writeFile(path.join(staging, name), render(slug, html));
      generated.add(name);
    }
    for (const name of generated) await rename(path.join(staging, name), path.join(outDir, name));
    // films.json and other non-SVG assets belong to other generators.
    for (const name of await readdir(outDir)) {
      if (name.endsWith(".svg") && !generated.has(name)) await rm(path.join(outDir, name));
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return generated.size;
}

if (import.meta.main) {
  const count = await buildDrawings(path.join(root, "public/drawings"), path.join(root, "content/drawings"));
  console.log(`Built ${count} drawings.`);
}
