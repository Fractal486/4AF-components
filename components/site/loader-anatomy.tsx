import type { ReactNode } from "react";
import { Figure } from "./figure";
import styles from "./loader-anatomy.module.css";

// Same 74° azimuth and 38° elevation as the data-table drawing.
const plane = "matrix(.9613 .1697 -.2756 .5918 0 0)";
const frames = [..."⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"];
const brailleBits = [1, 8, 2, 16, 4, 32, 64, 128];
const matrixSide = 6;
const cells = Array.from({ length: matrixSide ** 2 }, (_, i) => i);
const bars = Array.from({ length: 12 }, (_, i) => i);

function Glyph({ glyph, outline = false }: { glyph: string; outline?: boolean }) {
  const mask = glyph.charCodeAt(0) - 0x2800;
  return brailleBits.map((bit, i) => (outline || (mask & bit) !== 0) && (
    <circle key={bit} cx={(i % 2 - 0.5) * 18} cy={(Math.floor(i / 2) - 1.5) * 17} r="5.6" />
  ));
}

function Sheet({ level, label, anchor = -35, children }: {
  level: number; label: string; anchor?: number; children: ReactNode;
}) {
  return (
    <g className={styles.sheet} transform={`translate(0 ${(1 - level) * 60})`} tabIndex={0} role="group" aria-label={label}>
      <rect x="-48" y="-28" width="96" height="56" fill="transparent" />
      <g transform={plane}>
        {children}
      </g>
      <g className={styles.annotation} aria-hidden="true">
        <text textAnchor="end" x="-60" y="3">{label}</text>
        <path d={`M-55 0H${anchor}`} /><circle cx={anchor} r="1.25" />
      </g>
    </g>
  );
}

function Stack({ children, x }: { children: ReactNode; x: number }) {
  return (
    <g transform={`translate(${x} 117)`}>
      {children}
    </g>
  );
}

function AsciiStack() {
  return (
    <Stack x={103}>
      <Sheet level={0} label="Frame sequence" anchor={-42}>
        {frames.map((glyph, i) => (
          <g key={glyph} className={styles.print} transform={`translate(${(i % 5 - 2) * 19} ${Math.floor(i / 5) * 29 - 14}) scale(.34)`}>
            <Glyph glyph={glyph} />
          </g>
        ))}
      </Sheet>
      <Sheet level={1} label="Braille cell" anchor={-23}>
        <g className={styles.wire}><path d="M-22 -35h44v70h-44zM-22 0h44" /><Glyph glyph="⠀" outline /></g>
      </Sheet>
      <Sheet level={2} label="Active glyph" anchor={-12}>
        {frames.map((glyph, i) => (
          <g key={glyph} className={styles.frame} style={{ animationDelay: `${(i - 10) * 80}ms` }}><Glyph glyph={glyph} /></g>
        ))}
      </Sheet>
    </Stack>
  );
}

function MatrixStack() {
  return (
    <Stack x={309}>
      <Sheet level={0} label="Grid spacing">
        <g className={styles.wire}>
          <rect x="-36" y="-36" width="72" height="72" />
          {[-24, -12, 0, 12, 24].map(n => <path key={n} d={`M${n} -36v72M-36 ${n}h72`} />)}
        </g>
      </Sheet>
      {[1, 2].map(level => (
        <Sheet key={level} level={level} label={level === 1 ? "Resting cells" : "Column scan"}>
          {cells.map(i => <rect key={i} x={i % matrixSide * 12 - 34} y={Math.floor(i / matrixSide) * 12 - 34} width="8" height="8"
            className={level === 1 ? styles.rest : styles.scan} style={{ animationDelay: `${(i % matrixSide - 10) * 120}ms` }} />)}
        </Sheet>
      ))}
    </Stack>
  );
}

function ClassicStack() {
  return (
    <Stack x={515}>
      <Sheet level={0} label="Radial layout">
        <g className={styles.wire}>
          <circle r="35.25" /><circle r="17.25" />
          {bars.map(i => <path key={i} transform={`rotate(${i * 30})`} d="M16 0h21" />)}
          <path d="M-4 0h8M0 -4v8" />
        </g>
      </Sheet>
      {[1, 2].map(level => (
        <Sheet key={level} level={level} label={level === 1 ? "Bar geometry" : "Opacity trail"}>
          {bars.map(i => <rect key={i} x="17.25" y="-3" width="18" height="6" rx="3" transform={`rotate(${i * 30})`}
            className={level === 1 ? styles.wire : styles.bar} style={{ animationDelay: `${(i - 12) * 100}ms` }} />)}
        </Sheet>
      ))}
    </Stack>
  );
}

export function LoaderAnatomy() {
  return (
    <Figure>
      <div className={styles.figure} role="group" aria-label="Loader anatomy. Hover or focus a layer to see its label.">
        <svg viewBox="-50 0 718 236" role="group" aria-label="ASCII cycles ten Braille frames. Matrix scans columns over a resting grid. Classic fades twelve radial bars in sequence.">
          <AsciiStack /><MatrixStack /><ClassicStack />
        </svg>
        <div className={styles.names} aria-hidden="true"><span>ASCII</span><span>Matrix</span><span>Classic</span></div>
      </div>
    </Figure>
  );
}
