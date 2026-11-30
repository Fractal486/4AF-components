"use client";

import { useMemo, type ComponentProps, type CSSProperties } from "react";
import { cn } from "@/registry/lib/cn";
import { useMergedRefs } from "@/registry/lib/refs";
import { SHADER_NOISE, finite, useShaderBackground } from "@/registry/lib/shader-background";
import { pixelHorizonCanvasVariants, pixelHorizonVariants } from "./pixel-horizon.variants";

export type PixelHorizonPalette = "indigo" | "ember" | "ring" | "ink";

/** The indigo glow color; one `color` is drawn in shades like it. */
export const PIXEL_HORIZON_COLOR = "oklch(0.5 0.25 275)";

/**
 * The built-in palettes. A string is one color drawn in shades of itself; an array is the
 * ramp's stops from the dark background to the arch's bright rim.
 */
export const PIXEL_HORIZON_PALETTES: Record<PixelHorizonPalette, string | readonly string[]> = {
  // Near-black through night navy and saturated indigo to a lavender rim.
  indigo: [
    "oklch(0.04 0.012 290)",
    "oklch(0.2 0.09 278)",
    "oklch(0.45 0.23 276)",
    "oklch(0.665 0.162 283)",
    "oklch(0.734 0.118 285)",
  ],
  // The orange Halftone Horizon glows in, in shades.
  ember: "oklch(0.667 0.189 39.2)",
  // The theme's focus blue, in shades of itself.
  ring: "var(--ring)",
  // The page background through to the foreground, so it follows the theme.
  ink: ["var(--background)", "var(--muted)", "var(--muted-foreground)", "var(--foreground)"],
};

export interface PixelHorizonProps extends ComponentProps<"div"> {
  /** A built-in palette. `color` and `colors` override it. */
  palette?: PixelHorizonPalette;
  /** One color; the ramp is drawn in shades of it, from near-black to a pale rim. Overrides `palette`. */
  color?: string;
  /** 2–6 CSS colors from the background to the rim. Overrides `color` and `palette`. `var()` resolves. */
  colors?: readonly string[];
  /** Tile size in CSS pixels, gap included. */
  cellSize?: number;
  /** The gap between tiles, in CSS pixels. */
  gap?: number;
  /** The arch's radius. 1 spans the frame's width. */
  radius?: number;
  /** How wide the glowing band is. */
  thickness?: number;
  /** Where the arch's top sits, as a share of the height from the top edge. */
  horizon?: number;
  /** How much each tile twinkles on its own, 0–1. */
  shimmer?: number;
  /** Animation speed multiplier. */
  speed?: number;
  /** Shifts the drift and the twinkle. */
  seed?: number;
  /** The pointer lights a ragged-edged patch of tiles around it. Mouse and pen only. */
  hover?: boolean;
  /** Let the band drift and the tiles twinkle. Off, or under reduced motion, one still frame is drawn. */
  animate?: boolean;
  /** Seconds for the arch to rise and light up on first show. 0 skips the intro. */
  intro?: number;
}

const MAX_COLORS = 6;
/** How far the pointer's light reaches, in CSS pixels. */
const HOVER_RADIUS = 85;

// The background is near-black with a trace of the hue, as dark as the indigo palette's,
// whatever the color's own lightness. The other shades keep most of their chroma as they
// darken; the rim loses chroma and lightens.
function shadesOf(color: string) {
  const shade = (l: number, c: number, h: number) =>
    `oklch(from ${color} min(calc(l * ${l}), 0.97) calc(c * ${c}) calc(h + ${h}))`;
  return [`oklch(from ${color} 0.04 calc(c * 0.05) h)`, shade(0.48, 0.48, 2), color, shade(1.35, 0.55, 10)];
}

const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uCellSize;
uniform float uGap;
uniform float uDpr;
uniform float uRadius;
uniform float uThickness;
uniform float uHorizon;
uniform float uShimmer;
uniform float uSeed;
uniform vec4 uPointer;
uniform float uIntro;
uniform vec3 uColors[${MAX_COLORS}];
uniform float uCount;
${SHADER_NOISE}

vec3 ramp(float t) {
  float s = clamp(t, 0.0, 1.0) * (uCount - 1.0);
  vec3 c = uColors[0];
  for (int i = 1; i < ${MAX_COLORS}; i++) {
    if (float(i) >= uCount) break;
    c = mix(c, uColors[i], clamp(s - float(i - 1), 0.0, 1.0));
  }
  return c;
}

// 0 is the background, 1 the rim. The band is a circle's edge: it falls off quickly outside
// the rim and slowly through the ramp inside it.
float tone(vec2 c) {
  vec2 q = vec2(c.x - 0.5 * uRes.x, uRes.y - c.y);
  float R = 0.68 * uRadius * max(uRes.x, 1.3 * uRes.y);
  // The intro raises the arch from low in the frame as it brightens.
  vec2 rel = q - vec2(0.0, (uHorizon + (1.0 - uIntro) * 0.45) * uRes.y + R);
  float theta = atan(rel.x, -rel.y);
  float t = uTime * 0.1 + uSeed * 3.7;
  // The band's edges undulate slowly, mirrored about the middle.
  float wobble = 0.1 * (noise(vec2(abs(theta) * 2.5 + t * 0.7 + uSeed, t * 0.5)) - 0.5);
  float d = (length(rel) - R) / (0.26 * R * uThickness) + wobble;
  float v = d > 0.0 ? 1.0 - smoothstep(0.0, 0.5, d) : pow(clamp(1.0 + d * 0.75, 0.0, 1.0), 1.6);
  // A brightness that travels along the arch, dimmer down its legs and toward the bottom.
  v *= 0.9 + 0.2 * noise(vec2(abs(theta) * 4.0 - t * 1.5, d * 1.5 + uSeed));
  v *= mix(1.0, 0.78, smoothstep(0.25, 1.1, abs(theta)));
  v *= mix(1.0, 0.6, smoothstep(0.65, 1.0, q.y / uRes.y));
  return v * uIntro;
}

void main() {
  vec2 p = gl_FragCoord.xy;
  float S = uCellSize;
  // The grid is centered in the frame, so partial tiles split evenly between opposite edges.
  vec2 origin = mod(uRes, S) * 0.5;
  vec2 cell = floor((p - origin) / S);
  vec2 center = (cell + 0.5) * S + origin;

  float v = tone(center);
  // The pointer's light is a round patch with a ragged edge: each tile's own jitter scales its
  // distance, which barely shifts the bright middle but scatters the tiles at the rim. A
  // gentle, slowly drifting swell keeps the outline from reading as a perfect circle.
  vec2 fromPointer = (center - uPointer.xy) / uPointer.w;
  float angle = atan(fromPointer.y, fromPointer.x);
  float swell = 0.92 + 0.16 * noise(vec2(cos(angle), sin(angle)) * 1.1 + vec2(uTime * 0.3 + uSeed * 5.0, 3.1));
  float fray = 0.65 + 0.7 * hash(cell * 1.7 + uSeed * 23.0);
  v += uPointer.z * 0.3 * exp(-dot(fromPointer, fromPointer) * fray / (swell * swell));
  // Each tile twinkles on its own rate and phase, only where the band is lit.
  float rate = 0.8 + 1.6 * hash(cell + uSeed * 17.0);
  float phase = hash(cell.yx + 41.0) * 6.2832;
  v += uShimmer * 0.03 * sin(uTime * rate + phase) * smoothstep(0.05, 0.3, v);
  vec3 fill = ramp(v);

  // A rounded square inset by half the gap; the gap is the tile's color darkened.
  float half_ = 0.5 * (S - uGap);
  float corner = min(1.5 * uDpr, half_ * 0.4);
  vec2 box = abs(p - center) - (half_ - corner);
  float edge = length(max(box, 0.0)) + min(max(box.x, box.y), 0.0) - corner;
  float cover = 1.0 - smoothstep(-0.5, 0.5, edge);
  vec3 grout = mix(uColors[0], fill, 0.65);
  gl_FragColor = vec4(mix(grout, fill, cover), 1.0);
}
`;

/**
 * An arched horizon built from square tiles: a glowing band, bright at its rim and sinking
 * through the ramp toward the dark inside, quantized to a mosaic with fine gaps. Drawn by one
 * WebGL fragment shader behind the children; a CSS gradient of the same colors stands in
 * before the first frame and where WebGL is unavailable.
 *
 * The loop pauses offscreen, in hidden tabs, when `animate` is off, and under reduced motion.
 */
export function PixelHorizon({
  palette = "indigo",
  color,
  colors,
  cellSize = 14,
  gap = 1,
  radius = 1,
  thickness = 1,
  horizon = 0.27,
  shimmer = 0.5,
  speed = 1,
  seed = 0,
  hover = true,
  animate = true,
  intro = 2.4,
  className,
  style,
  children,
  ref,
  ...props
}: PixelHorizonProps) {
  const stops = useMemo(() => {
    const list = colors?.slice(0, MAX_COLORS);
    if (list && list.length >= 2) return list;
    if (color) return shadesOf(color);
    const preset = PIXEL_HORIZON_PALETTES[palette] ?? PIXEL_HORIZON_PALETTES.indigo;
    return typeof preset === "string" ? shadesOf(preset) : [...preset];
  }, [palette, color, colors]);

  const { rootRef, canvasRef, probeRef } = useShaderBackground({
    fragment: FRAGMENT,
    colors: stops,
    animate,
    speed,
    hover,
    intro,
    draw({ gl, uniform, dpr, colors: resolved, pointer, intro: introProgress }) {
      const size = finite(cellSize, 14, 3, 96);
      const flat = new Float32Array(MAX_COLORS * 3);
      resolved.forEach((rgb, index) => flat.set(rgb, index * 3));
      gl.uniform1f(uniform("uCellSize"), size * dpr);
      gl.uniform1f(uniform("uGap"), finite(gap, 1, 0, size / 2) * dpr);
      gl.uniform1f(uniform("uDpr"), dpr);
      gl.uniform1f(uniform("uRadius"), finite(radius, 1, 0.2, 3));
      gl.uniform1f(uniform("uThickness"), finite(thickness, 1, 0.1, 4));
      gl.uniform1f(uniform("uHorizon"), finite(horizon, 0.27, -1, 1.5));
      gl.uniform1f(uniform("uShimmer"), finite(shimmer, 0.5, 0, 1));
      gl.uniform1f(uniform("uSeed"), finite(seed, 0, -1e4, 1e4));
      gl.uniform4f(uniform("uPointer"), pointer[0], pointer[1], pointer[2], HOVER_RADIUS * dpr);
      gl.uniform3fv(uniform("uColors"), flat);
      gl.uniform1f(uniform("uCount"), resolved.length);
      gl.uniform1f(uniform("uIntro"), introProgress);
    },
  });
  const mergedRef = useMergedRefs(ref, rootRef);

  // The fallback approximates the arch with an ellipse at the same place.
  const [first = "black"] = stops;
  const fallbackStops = stops.map((stop, index) => `${stop} ${64 + (index * 34) / Math.max(1, stops.length - 1)}%`);

  return (
    <div
      {...props}
      ref={mergedRef}
      data-slot="pixel-horizon"
      data-palette={(colors && colors.length >= 2) || color ? "custom" : palette}
      data-animate={animate ? "true" : "false"}
      className={cn(pixelHorizonVariants(), className)}
      style={{
        backgroundColor: first,
        "--pixel-horizon-fallback": `radial-gradient(ellipse 68% 96% at 50% 123%, ${fallbackStops.join(", ")}, ${first} 106%)`,
        ...style,
      } as CSSProperties}
    >
      <canvas ref={canvasRef} aria-hidden="true" data-slot="pixel-horizon-canvas" className={pixelHorizonCanvasVariants()} />
      <span ref={probeRef} hidden />
      {children}
    </div>
  );
}
