import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { buildDrawings } from "../scripts/build-drawings.mjs";

let root, source, output;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "4af-drawings-"));
  source = path.join(root, "sources");
  output = path.join(root, "output");
  await mkdir(source);
  await mkdir(output);
});
afterEach(() => rm(root, { recursive: true, force: true }));

const sheet = `<style>.hatch { fill: url( '#abc' ); stroke: #abc }</style>
  <svg id="sheet" aria-label="Example drawing"><defs><pattern id="abc"></pattern></defs>
    <rect id="shape" class="hatch" style="fill:url(#abc)" stroke="url(#abc)"></rect>
    <use href="#shape"></use><use href="external.svg#shape"></use></svg>`;

it("scopes local references from styles, attributes and use elements", async () => {
  await writeFile(path.join(source, "example.html"), sheet);
  await writeFile(path.join(output, "obsolete.svg"), "old drawing");
  await writeFile(path.join(output, "films.json"), "{}");
  await buildDrawings(source, output);
  const svg = await readFile(path.join(output, "example.svg"), "utf8");
  expect(svg).toContain('id="example-abc"');
  expect(svg.match(/url\(#example-abc\)/g)).toHaveLength(3);
  expect(svg).toContain("stroke: color-mix(");
  expect(svg).toContain('href="#example-shape"');
  expect(svg).toContain('href="external.svg#shape"');
  expect((await readdir(output)).sort()).toEqual(["example.svg", "films.json"]);
});

it.each([
  [sheet.replace(" '#abc' ", "#missing"), "missing SVG target #missing"],
  [sheet.replace('href="#shape"', 'href="#missing"'), "missing SVG target #missing"],
  [sheet.replace('id="shape"', 'id="abc"'), "duplicate SVG id #abc"],
  [sheet + "<script>throw new Error('unfinished drawing')</script>", "drawing script failed"],
])("preserves previous files after a rendering error", async (invalid, message) => {
  await writeFile(path.join(source, "first.html"), sheet);
  await writeFile(path.join(source, "last.html"), invalid);
  await writeFile(path.join(output, "first.svg"), "previous drawing");
  await writeFile(path.join(output, "obsolete.svg"), "previous extra");
  await expect(buildDrawings(source, output)).rejects.toThrow(`last: ${message}`);
  expect((await readdir(output)).sort()).toEqual(["first.svg", "obsolete.svg"]);
  expect(await readFile(path.join(output, "first.svg"), "utf8")).toBe("previous drawing");
  expect(await readFile(path.join(output, "obsolete.svg"), "utf8")).toBe("previous extra");
});

it("keeps projected pens proportional to the displayed sheet across skewed and nested transforms", async () => {
  await writeFile(path.join(source, "pens.html"), `<style>
    .pen { vector-effect: non-scaling-stroke }
    .slot { stroke-dasharray: 4 3; stroke-width: .8 }
    </style>
    <svg id="sheet" viewBox="0 0 1700 1060" aria-label="Projected pens">
      <g transform="scale(2)" stroke-dashoffset="1">
        <g transform="matrix(11.28 2.04 -4.08 5.64 690 690)" class="slot">
          <rect class="pen" x="0" y="0" width="9.1" height="9.1"/>
          <line class="pen" x1="0" y1="0" x2="0" y2="10" style="stroke-width:2px"/>
          <path class="pen" d="M0 0h10" pathLength="100" stroke-dasharray="75 25"/>
          <rect width="2" height="2"/>
        </g>
      </g>
    </svg>`);
  await buildDrawings(source, output);
  const svg = await readFile(path.join(output, "pens.svg"), "utf8");
  expect(svg).toContain("--dw-sheet-unit:calc(100cqw / 1700)");
  expect(svg).toContain("aspect-ratio:1700/1060");
  expect(svg).toContain("vector-effect: non-scaling-stroke");
  expect(svg).toContain("stroke-width: calc(.8 * var(--dw-sheet-unit))");
  expect(svg).toContain("stroke-width: calc(2 * var(--dw-sheet-unit))");
  expect(svg).toContain("stroke-dasharray: calc(4 * var(--dw-sheet-unit)) calc(3 * var(--dw-sheet-unit))");
  expect(svg).toContain("stroke-dashoffset: calc(1 * var(--dw-sheet-unit))");
  expect(svg).toMatch(/pathLength="100" stroke-dasharray="75 25" style="stroke-width:[^"]*"/);
  expect(svg).toContain('<rect width="2" height="2"></rect>');
});
