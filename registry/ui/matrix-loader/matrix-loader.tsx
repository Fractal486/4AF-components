"use client";

import {
  forwardRef,
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type CSSProperties,
} from "react";
import { cn } from "@/registry/lib/cn";
import {
  matrixLoaderRestVariants,
  matrixLoaderVariants,
  type MatrixLoaderVariants,
} from "./matrix-loader.variants";

export type MatrixLoaderVariant =
  | "scan"
  | "hash"
  | "attention"
  | "backprop"
  | "beacon"
  | "compile"
  | "drift"
  | "gradient-descent"
  | "helix"
  | "vector-index";
export type MatrixLoaderSize = NonNullable<MatrixLoaderVariants["size"]>;
export type MatrixLoaderShape = NonNullable<MatrixLoaderVariants["shape"]>;
export type MatrixLoaderGrid = 3 | 4 | 5 | 6 | 7 | 8;
export type MatrixLoaderPalette = "ink" | "ember" | "ring" | "sodium" | "nebula";

type Rgb = readonly [number, number, number];

/**
 * A palette: a swatch color (for pickers and docs) and, for the colored palettes, a ramp of
 * sRGB colors (0–1) from a dot's brightness to its color, at the levels in `RAMP_LEVELS`.
 */
export interface MatrixLoaderTones {
  color: string;
  ramp?: readonly Rgb[];
}

/**
 * Ink's brightness curve: the dots' opacity at the levels in `RAMP_LEVELS`. It matches the
 * colored ramps' shape without their color, so ink keeps the theme's foreground while its
 * resting dots, even scan's and hash's at 0.45, stay faint and only lit dots come up full.
 */
const INK_CURVE = [0, 0.12, 0.2, 0.7, 0.92, 1] as const;

/**
 * The brightness levels a ramp's stops sit at: off, resting, faint, lit, bright, and peak. The
 * dark end runs to 0.5, so patterns that never dim a dot below 0.45 (scan and hash) still rest
 * on a faint tint, and the saturated color only arrives as a dot is truly lit.
 */
const RAMP_LEVELS = [0, 0.1, 0.5, 0.75, 0.9, 1] as const;

/**
 * The palettes. A colored palette is a heat map: a dot's brightness picks its color along the
 * ramp, from a dark tint where it rests through the saturated color to white only at its
 * peak. `ink` is the theme's foreground, flat, as it always was, so it follows light and dark.
 * `ring` is the default theme's focus blue, fixed, since the ramp needs set numbers.
 */
export const MATRIX_LOADER_PALETTES: Record<MatrixLoaderPalette, MatrixLoaderTones> = {
  ink: { color: "var(--foreground)" },
  ember: {
    color: "oklch(0.62 0.21 33)",
    ramp: [[0, 0, 0], [0.2, 0.06, 0.04], [0.3, 0.08, 0.05], [0.85, 0.25, 0.12], [0.98, 0.58, 0.4], [1, 0.96, 0.93]],
  },
  ring: {
    color: "oklch(0.62 0.19 255)",
    ramp: [[0, 0, 0], [0.04, 0.08, 0.2], [0.06, 0.12, 0.32], [0.25, 0.52, 0.95], [0.62, 0.83, 1], [0.95, 0.98, 1]],
  },
  sodium: {
    color: "oklch(0.8 0.16 75)",
    ramp: [[0, 0, 0], [0.2, 0.12, 0.03], [0.3, 0.18, 0.04], [0.93, 0.64, 0.15], [0.99, 0.85, 0.48], [1, 0.98, 0.92]],
  },
  nebula: {
    color: "oklch(0.62 0.18 292)",
    ramp: [[0, 0, 0], [0.12, 0.07, 0.22], [0.18, 0.11, 0.32], [0.55, 0.42, 0.93], [0.8, 0.72, 1], [0.97, 0.95, 1]],
  },
};

/** Stops at `RAMP_LEVELS`, read at evenly spaced brightness levels as a filter table. */
function curveTable(stops: readonly number[], samples = 21) {
  const at = (level: number) => {
    let index = 1;
    while (index < RAMP_LEVELS.length - 1 && level > RAMP_LEVELS[index]!) index++;
    const from = RAMP_LEVELS[index - 1]!;
    const to = RAMP_LEVELS[index]!;
    const t = to === from ? 0 : (level - from) / (to - from);
    const low = stops[index - 1]!;
    const high = stops[index]!;
    return low + (high - low) * Math.min(1, Math.max(0, t));
  };
  return Array.from({ length: samples }, (_, i) => at(i / (samples - 1)).toFixed(3)).join(" ");
}

/** A ramp as one table per channel, for feFuncR/G/B. */
function rampTables(ramp: readonly Rgb[]) {
  return [0, 1, 2].map((channel) => curveTable(ramp.map((color) => color[channel]!)));
}

/** Each size's box in CSS px, and the gap's preferred share of a dot. */
const BOXES: Record<MatrixLoaderSize, { box: number; ratio: number }> = {
  sm: { box: 14, ratio: 1 },
  md: { box: 18, ratio: 0.6667 },
  lg: { box: 25, ratio: 0.75 },
};

const GRIDS: readonly MatrixLoaderGrid[] = [3, 4, 5, 6, 7, 8];

/** A grid's layout in CSS px: its dot, its gap, and the margin before it. */
export interface MatrixLoaderGeometry {
  dot: number;
  gap: number;
  pad: number;
}

/**
 * Lays a grid out on whole device pixels, so every dot is the same size and every gap the same
 * width on the screen it's drawn on: a whole-CSS-pixel gap at 125% display scaling would be
 * 1.25 device pixels, and the browser would round alternate gaps to 1 and 2. The dot and gap
 * fill as much of the box as they can (leaving at most a fifth of it as margin), keeping the
 * gap's share of a dot near the size's own where possible. `null` when nothing fits, as an
 * 8×8 grid in a 14px box at 1×.
 */
export function matrixLoaderGeometry(
  size: MatrixLoaderSize,
  grid: number,
  dpr = 1,
  gaps = true,
): MatrixLoaderGeometry | null {
  const { box, ratio } = BOXES[size] ?? BOXES.sm;
  const scale = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  const space = Math.round(box * scale);
  // Without gaps the dots touch: each takes a whole-device-pixel share of the box, and the
  // remainder (under one dot per side) is the margin. Every grid fits that way.
  if (!gaps) {
    const dot = Math.floor(space / grid);
    if (dot < 1) return null;
    return { dot: dot / scale, gap: 0, pad: Math.floor((space - grid * dot) / 2) / scale };
  }
  let best: { off: boolean; total: number; miss: number; dot: number; gap: number } | null = null;
  for (let dot = 1; dot <= space; dot++) {
    for (let gap = 1; gap <= dot; gap++) {
      const total = grid * dot + (grid - 1) * gap;
      if (total > space || space - total > space * 0.2) continue;
      const miss = Math.abs(gap / dot - ratio);
      const off = miss > 0.35;
      // A gap near the size's share first, then the fullest fill, then the nearest share.
      const better = !best
        || (off !== best.off ? !off : total !== best.total ? total > best.total : miss < best.miss);
      if (better) best = { off, total, miss, dot, gap };
    }
  }
  if (!best) return null;
  return {
    dot: best.dot / scale,
    gap: best.gap / scale,
    pad: Math.floor((space - best.total) / 2) / scale,
  };
}

/** The grids a size can draw on a display of this pixel ratio. */
export function matrixLoaderGrids(size: MatrixLoaderSize, dpr = 1, gaps = true): MatrixLoaderGrid[] {
  return GRIDS.filter((grid) => matrixLoaderGeometry(size, grid, dpr, gaps) !== null);
}

/** The grid a size actually draws: the requested one, or the largest it can draw below it. */
function fitGrid(size: MatrixLoaderSize, requested: number, dpr: number, gaps: boolean) {
  const grids = matrixLoaderGrids(size, dpr, gaps);
  const wanted = Number.isFinite(requested) ? Math.round(requested) : 4;
  return [...grids].reverse().find((grid) => grid <= wanted) ?? grids[0] ?? 4;
}

/** The display's pixel ratio, kept current as the window moves between screens or zooms. */
function subscribeDpr(change: () => void) {
  const currentResolution = () => window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  let media = currentResolution();
  const onChange = () => {
    media.removeEventListener("change", onChange);
    media = currentResolution();
    media.addEventListener("change", onChange);
    change();
  };
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}




const MIN_GRID = 3;
const MAX_GRID = 8;

type MatrixLoaderStyle = CSSProperties & {
  [key: string]: string | number | undefined;
};

export interface MatrixLoaderProps
  extends Omit<ComponentProps<"div">, "children" | "style"> {
  /** The delay pattern used to wake the dots. */
  variant?: MatrixLoaderVariant;
  /**
   * Dots per side, from 3 (3×3) to 8 (8×8). The loader keeps its size; more dots are smaller.
   * Each size draws only the grids that fit its box on whole device pixels on the current
   * display (`matrixLoaderGrids`); any other falls back to the largest it can draw below it.
   */
  grid?: MatrixLoaderGrid;
  /** Space between the dots. Off, the dots touch and every grid fits every size. */
  gaps?: boolean;
  /** Square cells or round dots. */
  shape?: MatrixLoaderShape;
  /** The dots' color set. Set `--matrix-active` in `style` for any other color. */
  palette?: MatrixLoaderPalette;
  /** The loader's overall size, whatever the grid. */
  size?: MatrixLoaderSize;
  /** Seconds per full cycle. Defaults to the pattern's own cycle. */
  duration?: number;
  /** Whether to render the spinner. Omit to always show it. */
  loading?: boolean;
  /**
   * The optional accessible status label. Without a label the visual loader is hidden
   * from assistive technology so nearby status text can do the announcing.
   */
  label?: string;
  style?: MatrixLoaderStyle;
}

/** Clockwise angle from straight up around the grid centre, as a fraction of a turn. */
function turn(row: number, column: number, n: number) {
  const centre = (n - 1) / 2;
  const dx = column - centre;
  const dy = row - centre;
  if (dx === 0 && dy === 0) return 0.25;
  const angle = Math.atan2(dx, -dy) / (2 * Math.PI);
  return angle < 0 ? angle + 1 : angle;
}

interface Pattern {
  /** Keyframes in the 4AF theme. */
  keyframes: string;
  /** Default seconds per cycle. */
  cycle: number;
  easing: string;
  /** Per-dot delays as fractions of the cycle; two delays run two composed passes. */
  delays: (row: number, column: number, n: number) => number[];
}

/**
 * The scan and hash pulse is the theme's `matrix-pulse`, with no backwards fill. The other
 * patterns' delays are rules of row, column and grid size. They were written for 4×4 and 5×5;
 * larger grids are measured in 5×5 steps (see `stepScale`), so a sweep spans the same share of
 * the cycle rather than running past it.
 */
const PATTERNS: Record<Exclude<MatrixLoaderVariant, "scan" | "hash">, Pattern> = {
  // Rows light top to bottom in a steady sweep.
  attention: { keyframes: "matrix-attention", cycle: 1.8, easing: "linear", delays: (r) => [(r * 0.28) / 1.8] },
  // Pulses propagate forward then back across columns.
  backprop: {
    keyframes: "matrix-backprop",
    cycle: 2.8,
    easing: "linear",
    delays: (_, c, n) => [(c * 0.24) / 2.8, (0.44 + (2 * (n - 1) - c) * 0.24) / 2.8],
  },
  // A bright pulse rotates around the grid.
  beacon: { keyframes: "matrix-beacon", cycle: 2.4, easing: "linear", delays: (r, c, n) => [-turn(r, c, n)] },
  // Rows resolve from the bottom up.
  compile: { keyframes: "matrix-compile", cycle: 2, easing: "linear", delays: (r, _, n) => [((n - 1 - r) * 0.2) / 2] },
  // A soft wave drifts along the diagonal.
  drift: {
    keyframes: "matrix-drift",
    cycle: 3.2,
    easing: "cubic-bezier(0.4, 0, 0.6, 1)",
    delays: (r, c) => [((r + c) * 0.24) / 3.2],
  },
  // Rows descend, fading as they settle.
  "gradient-descent": {
    keyframes: "matrix-gradient-descent",
    cycle: 2.4,
    easing: "cubic-bezier(0.55, 0.085, 0.68, 0.53)",
    delays: (r) => [(r * 0.32) / 2.4],
  },
  // Brightness winds around like a strand.
  helix: {
    keyframes: "matrix-helix",
    cycle: 2.6,
    easing: "cubic-bezier(0.45, 0.05, 0.55, 0.95)",
    delays: (r, c, n) => [-turn(r, c, n)],
  },
  // Diagonals index across the grid.
  "vector-index": {
    keyframes: "matrix-vector-index",
    cycle: 2.4,
    easing: "linear",
    delays: (r, c) => [((r + c) * 0.22) / 2.4],
  },
};

const PULSE_CYCLE = 1.2;

/** Per dot for `hash`: a start point in the cycle, and the cycle stretched or shrunk. */
interface Jitter {
  phase: number;
  stretch: number;
}

function randomJitter(count: number): Jitter[] {
  return Array.from({ length: count }, () => ({ phase: Math.random(), stretch: 0.7 + Math.random() * 0.6 }));
}

/** Larger grids take shorter steps, so their patterns span what a 5×5 grid's do. */
function stepScale(n: number) {
  return n > 5 ? 4 / (n - 1) : 1;
}

function dotStyle(variant: MatrixLoaderVariant, index: number, n: number, jitter?: Jitter): MatrixLoaderStyle {
  const row = Math.floor(index / n);
  const column = index % n;
  if (variant === "scan") {
    return {
      "--matrix-delay": column / 10,
      // The same moment one cycle earlier, as a negative delay: every column is mid-cycle from
      // the first frame. A positive delay left the later columns unanimated until it ran out,
      // at full opacity (white, in a colored palette), so the start lit nearly every dot.
      animationDelay: "calc((var(--matrix-delay, 0) - 1) * var(--matrix-cycle, 1.2s))",
    };
  }
  if (variant === "hash") {
    // Each dot runs its own cycle length from a random point in it, so the order drifts
    // and never repeats. Until the client picks values, the dots pulse together.
    const { phase, stretch } = jitter ?? { phase: 0, stretch: 1 };
    return {
      animationDelay: `calc(${-phase} * var(--matrix-cycle, 1.2s))`,
      animationDuration: `calc(${stretch} * var(--matrix-cycle, 1.2s))`,
    };
  }
  const pattern = PATTERNS[variant];
  // Rows and columns in scaled steps; the grid's span scales with them, so turns and
  // mirror points stay where they were.
  const step = stepScale(n);
  const delays = pattern.delays(row * step, column * step, (n - 1) * step + 1);
  const pass = `${pattern.keyframes} var(--matrix-cycle) ${pattern.easing} infinite both`;
  return {
    animation: delays.map(() => pass).join(", "),
    animationDelay: delays.map((delay) => `calc(${delay} * var(--matrix-cycle))`).join(", "),
    // Two passes add onto a resting opacity rather than replacing each other.
    ...(delays.length > 1 ? { animationComposition: "add", opacity: 0.16 } : null),
  };
}

/**
 * A compact matrix loader: a 3×3 to 8×8 grid of square cells or round dots in a box of fixed
 * size, with ten patterns.
 *
 * The animation is CSS-only; `hash` picks its random per-dot timing on the client. The
 * per-dot delays are data, while the keyframes live in the 4AF theme so an installed copy
 * carries everything it needs. Looping indicators keep their own duration under reduced
 * motion instead of collapsing to a strobe.
 */
export const MatrixLoader = forwardRef<HTMLDivElement, MatrixLoaderProps>(
  function MatrixLoader(
    {
      className,
      duration,
      grid = 4,
      loading = true,
      label,
      palette = "ink",
      shape = "square",
      gaps = true,
      size = "sm",
      style,
      variant = "scan",
      ...props
    },
    ref,
  ) {
    // The server has no display: it lays out for 1×, and the client re-snaps after hydrating.
    const dpr = useSyncExternalStore(subscribeDpr, () => window.devicePixelRatio || 1, () => 1);
    const requested = Math.min(MAX_GRID, Math.max(MIN_GRID, grid));
    const { n, dot, gap, pad } = useMemo(() => {
      const fitted = fitGrid(size, requested, dpr, gaps);
      return { n: fitted, ...(matrixLoaderGeometry(size, fitted, dpr, gaps) ?? { dot: 2, gap: 2, pad: 0 }) };
    }, [size, requested, dpr, gaps]);
    const [jitter, setJitter] = useState<Jitter[]>();
    // Only letters, digits, and hyphens, so the id is safe inside `url(#…)`.
    const filterId = `matrix-ramp-${useId().replace(/[^a-zA-Z0-9-]/g, "")}`;

    useEffect(() => {
      if (!loading || variant !== "hash") return;
      // Random values only exist on the client: rendering them would break hydration. They
      // arrive on the next frame, so the first paint matches the server's.
      const frame = requestAnimationFrame(() => setJitter(randomJitter(n * n)));
      return () => cancelAnimationFrame(frame);
    }, [loading, n, variant]);

    if (!loading) return null;
    const ramp = MATRIX_LOADER_PALETTES[palette]?.ramp;
    const fallback = variant === "scan" || variant === "hash" ? PULSE_CYCLE : PATTERNS[variant].cycle;
    const cycle = duration !== undefined && Number.isFinite(duration) && duration > 0 ? duration : fallback;

    return (
      <div
        ref={ref}
        data-size={size}
        data-slot="matrix-loader"
        data-variant={variant}
        data-grid={n}
        data-shape={shape}
        data-gaps={gaps ? "true" : "false"}
        data-palette={palette}
        className={cn(matrixLoaderVariants({ size, shape, colored: Boolean(ramp) }), className)}
        style={{
          "--matrix-n": n,
          "--matrix-dot": `${dot}px`,
          "--matrix-gap": `${gap}px`,
          "--matrix-pad": `${pad}px`,
          "--matrix-cycle": String(cycle) + "s",
          // A colored palette draws white dots and maps their brightness to its ramp.
          "--matrix-active": ramp ? "white" : MATRIX_LOADER_PALETTES.ink.color,
          // Every palette runs through a filter: the colored ones map brightness to their ramp,
          // ink reshapes its opacity along the same curve.
          filter: `url(#${filterId})`,
          ...style,
        } as MatrixLoaderStyle}
        role={label ? "status" : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
        {...props}
      >
        {/* The resting dots, a still layer under the animated ones in the same grid. */}
        <span aria-hidden="true" data-slot="matrix-loader-rest" className={matrixLoaderRestVariants()}>
          {Array.from({ length: n * n }, (_, index) => (
            <b key={index} />
          ))}
        </span>
        {Array.from({ length: n * n }, (_, index) => (
          <i key={index} aria-hidden="true" style={dotStyle(variant, index, n, jitter?.[index])} />
        ))}
        {ramp ? <RampFilter id={filterId} ramp={ramp} glow={dot * 0.9} /> : <InkFilter id={filterId} />}
      </div>
    );
  },
);

MatrixLoader.displayName = "MatrixLoader";

/** Ink's curve: only the dots' opacity is reshaped, so they keep the theme's foreground. */
function InkFilter({ id }: { id: string }) {
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute">
      <filter id={id} colorInterpolationFilters="sRGB">
        <feComponentTransfer>
          <feFuncA type="table" tableValues={curveTable(INK_CURVE)} />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}

/**
 * The heat map: the dots' brightness (their alpha, as they are white) becomes each channel's
 * input, the ramp maps it to a color, any dot at all is made opaque so resting dots hold
 * their dark tint, and a blur of the result is laid under it as a glow.
 */
function RampFilter({ id, ramp, glow }: { id: string; ramp: readonly Rgb[]; glow: number }) {
  const [red, green, blue] = rampTables(ramp);
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute">
      <filter id={id} x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 1 0" />
        <feComponentTransfer result="mapped">
          <feFuncR type="table" tableValues={red} />
          <feFuncG type="table" tableValues={green} />
          <feFuncB type="table" tableValues={blue} />
          <feFuncA type="table" tableValues="0 1 1 1 1 1 1 1 1 1 1" />
        </feComponentTransfer>
        <feGaussianBlur in="mapped" stdDeviation={glow} result="blur" />
        <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.7 0" result="glow" />
        <feMerge>
          <feMergeNode in="glow" />
          <feMergeNode in="mapped" />
        </feMerge>
      </filter>
    </svg>
  );
}
