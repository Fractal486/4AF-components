// node scripts/anatomy/data-table.mjs [--light]
// A registration proof of the small-density release table. Four feet and pads
// support the bed. The viewport, data cells, pinned strips and toolbar
// share the table's coordinate system at rest.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import postcss from "postcss";
import * as k from "./kit/iso-kit.mjs";
import { mount } from "./data-table.live.mjs";
import { RELEASES } from "../../inspector/entries/release-records.ts";

const width = 944, height = 370;
const rulerOffset = 38;

const rect = (x, y, w, d, r = 0) => ({ x, y, w, d, r });
const bed = rect(-13, -13, width + 26, height + 26, 4);
const film = k.insetPlan(bed, 3);
const layers = ["Scroll viewport", "Body & totals", "Header & pins", "Toolbar & pager"];
const lift = 150;
const fit = k.fitProjection(k.boxCorners(bed, -8, (lift + 1) * 3 + 3), 953, 645,
  { pad: 9, azimuth: 74, elevation: 38 });
const P = { ...fit, origin: [fit.origin[0] + 142, fit.origin[1] + 5] };
const pins = k.corners(film, 4);
const at = (x, y, z) => k.iso([x, y, z], P);
const plane = (x, y, z, ink) => `<g transform="${k.topMatrix([x, y], z, P)}">${ink}</g>`;
const solid = (plan, z, h, tone, bevel = 0) =>
  k.solidSvg(k.slabOf(plan, z, h, P, 6, bevel), { tone, crease: bevel ? "lo" : "none" });
const outline = (plan, z, tone) => k.lineSvg(k.planOutline(plan, z, P), { tone });
const targets = z => pins.map(([x, y]) => plane(x, y, z,
  '<g class="register"><circle r="1.8"/><path d="M-1.8 0h3.6 M0-1.8v3.6"/></g>')).join("");

function baseDimensions() {
  const left = -rulerOffset;
  // Match the perpendicular gap on screen despite the foreshortened depth axis.
  const xScale = Math.hypot(...k.axisVector(P, [1, 0, 0]));
  const yScale = Math.hypot(...k.axisVector(P, [0, 1, 0]));
  const front = height + rulerOffset * xScale / yScale;
  const line = (x1, y1, x2, y2) => k.lineOnTop([x1, y1], [x2, y2], 0, P);
  const rulers = [
    line(0, front, width, front), ...[0, width].map(x => line(x, front - 6, x, front + 6)),
    line(left, 0, left, height), ...[0, height].map(y => line(left - 5, y, left + 5, y)),
  ];
  return [
    k.lineSvg(rulers.join(""), { tone: "blue", free: true }),
    k.faceTextSvg(k.topMatrix([width / 2, front + 16], 0, P), `W ${width}`, { size: 15, anchor: "middle" }),
    k.faceTextSvg(k.topMatrix([left - 6, height * 0.92], 0, P, "y"), `H ${height}`, { size: 15, anchor: "middle" }),
    k.lineSvg(line(width / 2, -8, width / 2, height + 8) + line(-8, height / 2, width + 8, height / 2),
      { tone: "lo", className: "dd-centre", free: true }),
  ].join("");
}

function viewport() {
  const out = [`<path class="iso-halo" d="${k.haloOf(bed, -8, 5, P)}"/>`];
  for (const [x, y] of k.corners(bed, 10).sort((a, b) => k.depthOf([...a, 0], P) - k.depthOf([...b, 0], P))) {
    out.push(solid(rect(x-5, y-5, 10, 10, 2), -8, 2, "lo"),
      solid(rect(x-4, y-4, 8, 8, 1.5), -6, 3, "lo"));
  }
  out.push(solid(bed, -3, 3, "mid", 1), outline(k.insetPlan(bed, 2), 0, "lo"),
    outline(rect(0, 0, width, height), 0, "mid"), targets(0), baseDimensions());
  // The numeric scale follows row pitch, with one full tick per heading/row.
  out.push(plane(-6, 0, 0, `<path class="register" d="M0 0v${height}${Array.from(
    { length: height / 6 + 1 }, (_, i) => `M0 ${i * 6}h${i % 6 === 0 ? -4 : -2}`).join("")}"/>`));
  out.push(k.faceTextSvg(k.topMatrix([width/2, height + 9], 0, P), "36 PX / ROW", { size: 5.5, anchor: "middle" }));
  return out.join("");
}
function carrier(z) {
  const bounds = `x="${film.x}" y="${film.y}" width="${film.w}" height="${film.d}"`;
  const backing = z === 1 ? `<foreignObject ${bounds} pointer-events="none" aria-hidden="true">
    <div xmlns="http://www.w3.org/1999/xhtml" class="frost"></div></foreignObject>` : "";
  return plane(0, 0, z, backing + `<rect class="film" ${bounds} rx="2"/>`) + targets(z);
}
function face(i) {
  return `<g class="face" data-face="${i}" transform="${k.topMatrix([0,0], i, P)}"></g>`;
}
const lead = pins.find(([x,y]) => x < 0 && y > height);
const body = [];
for (const [i, name] of layers.entries()) {
  const [x,y] = at(...lead, i);
  if (i) body.push(`<path data-guide class="iso-line" data-tone="blue" data-dashed/>`);
  const art = (i === 0 ? viewport() : "") + face(i);
  body.push(`<g data-layer="${i}" class="${i ? "proof-pane" : ""}" transform="${k.translateAlong(P, [0,0,i*lift])}">
    ${i ? carrier(i) : ""}${art}<g class="callout" transform="translate(0 ${y})">
    <text x="${x - 22}" y="3" text-anchor="end">0${i+1}  ${name.toUpperCase().replace("&", "&amp;")}</text>
    <path d="M${x - 16} 0H${x}"/><circle cx="${x}" r="1.2"/></g></g>`);
}
const svg = k.figureSvg({ width: 1110, height: 660,
  label: "Release table separated into the scroll viewport, cell grid, pinned header and checkbox column, and toolbar and pagination.",
  body: `<g data-proof>${body.join("")}</g>` }).replace('role="img"', 'role="group"');
const model = { records: RELEASES, width, height, rulerOffset, center: at(width/2, height/2, 0), pins: pins.map(([x,y]) => at(x,y,0)), lift, rise: k.screenRise(1, P) };
const { document } = new JSDOM().window;
const figure = document.createElement("figure");
figure.innerHTML = `<div class="iso-stage" inert>${svg}</div>`;
// The static article includes the populated SVG before the controls hydrate.
mount(figure, model, false);
const markup = figure.innerHTML;

const css = ["site.css", "proof-glass.css", "data-table.css"].map(file =>
  readFileSync(new URL(file, import.meta.url), "utf8")).join("\n");
const light = process.argv.includes("--light");
const out = new URL("../../public/anatomy/", import.meta.url);
mkdirSync(out, { recursive: true });
const file = new URL(`data-table${light ? "-light" : ""}.html`, out);
if (!light) {
  // The article follows the site's theme class, including before hydration.
  const styles = postcss.parse(k.ISO_CSS + css);
  const base = postcss.atRule({ name: "scope", params: "(.engineering-anatomy)" });
  const lightTheme = postcss.atRule({ name: "scope", params: "(:root:not(.dark, [data-theme=dark]) .engineering-anatomy)" });
  for (const node of [...styles.nodes]) {
    if (node.type === "rule" && node.selector.includes('[data-theme="light"]')) {
      node.selector = node.selector.replace('.iso[data-theme="light"]', ".iso").replace('[data-theme="light"]', ".iso");
      lightTheme.append(node);
    } else {
      base.append(node);
    }
  }
  const content = new URL("../../content/anatomy/", import.meta.url);
  mkdirSync(content, { recursive: true });
  const xs = k.boxCorners(bed, -3, 0).map(point => k.iso(point, P)[0]);
  const left = Math.min(...xs), right = Math.max(...xs);
  figure.querySelector("svg").setAttribute("viewBox", `${left} 0 ${right - left} 660`);
  const articleModel = { ...model, centerX: (left + right) / 2 };
  mount(figure, articleModel, false);
  writeFileSync(new URL("data-table.json", content), JSON.stringify({ markup: figure.innerHTML, model: articleModel, css: base.toString() + lightTheme.toString() }));
}
writeFileSync(file, k.pageHtml({ title: "Data table anatomy", theme: light ? "light" : "dark", width: 1360,
  body: `<style>${css}</style><figure class="data-table-anatomy" aria-label="Data table anatomy">${markup}</figure>`,
  script: `(${mount})(document.querySelector(".data-table-anatomy"), ${JSON.stringify(model)});` }));
console.log(file.href);
