"use client";

import { useEffect, useMemo, useRef, type ComponentProps, type CSSProperties } from "react";
import { cn } from "@/registry/lib/cn";
import { useMergedRefs } from "@/registry/lib/refs";
import { SHADER_NOISE, finite, useShaderBackground, type ShaderFrame } from "@/registry/lib/shader-background";
import { asciiHorizonCanvasVariants, asciiHorizonVariants } from "./ascii-horizon.variants";

export type AsciiHorizonPalette = "ember" | "phosphor" | "ring" | "ink";

/** A palette's characters, the brightest characters, and the background behind them. */
export interface AsciiHorizonColors {
  color: string;
  hot?: string;
  background: string;
}

/** The ember glow color. */
export const ASCII_HORIZON_COLOR = "oklch(0.68 0.2 40)";

/** Characters from the darkest cell to the brightest. The first is usually a space. */
export const ASCII_HORIZON_CHARACTERS = " .=+xX0S8#@";

export const ASCII_HORIZON_PALETTES: Record<AsciiHorizonPalette, AsciiHorizonColors> = {
  // Orange characters on warm black, the brightest paling toward a candle yellow.
  ember: { color: ASCII_HORIZON_COLOR, background: "oklch(0.06 0.004 45)" },
  // Terminal green.
  phosphor: { color: "oklch(0.8 0.19 148)", background: "oklch(0.06 0.008 160)" },
  // The theme's focus blue on near-black, with a trace of its hue.
  ring: { color: "var(--ring)", background: "oklch(from var(--ring) 0.06 calc(c * 0.05) h)" },
  // The page's own foreground on its background, so it follows the theme.
  ink: { color: "var(--foreground)", hot: "var(--foreground)", background: "var(--background)" },
};

export interface AsciiHorizonProps extends ComponentProps<"div"> {
  /** A built-in palette. `color` and `background` override its parts. */
  palette?: AsciiHorizonPalette;
  /** The characters' and the glow's color. The brightest characters pale toward white. */
  color?: string;
  /** The color behind the characters. */
  background?: string;
  /** Characters from the darkest cell to the brightest, 2–24 of them. */
  characters?: string;
  /** Character size in CSS pixels; it sets the grid. */
  fontSize?: number;
  /** Strength of the soft glow behind the characters. 0 leaves bare characters. */
  glow?: number;
  /** How many inner arcs ripple out toward the horizon, 0–6. */
  rings?: number;
  /** How much characters reroll on their own clock, 0–1. */
  flicker?: number;
  /** Animation speed multiplier. */
  speed?: number;
  /** Shifts the shimmer and the flicker. */
  seed?: number;
  /** Where the horizon's top sits, as a share of the height from the top edge. */
  horizon?: number;
  /** The pointer lights the characters around it. Mouse and pen only. */
  hover?: boolean;
  /** Let the arcs ripple and the characters flicker. Off, or under reduced motion, one still frame is drawn. */
  animate?: boolean;
  /** Seconds for the arcs to rise and light up on first show. 0 skips the intro. */
  intro?: number;
}

const MAX_GLYPHS = 24;
const MAX_RINGS = 6;
/** A monospace advance is about 0.6em; the rows are set solid. */
const ADVANCE = 0.6;
const LINE = 1.05;
/** How far the pointer's light reaches, in CSS pixels. */
const HOVER_RADIUS = 120;

/** The brightest characters: the color lighter, with less chroma, warming toward white. */
function hotOf(color: string) {
  return `oklch(from ${color} min(calc(l * 1.4), 0.97) calc(c * 0.45) calc(h + 25))`;
}

const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uCell;
uniform float uGlyphs;
uniform sampler2D uAtlas;
uniform vec3 uColors[3];
uniform float uGlow;
uniform float uRings;
uniform float uFlicker;
uniform float uSeed;
uniform vec4 uPointer;
uniform float uIntro;
uniform float uHorizon;
${SHADER_NOISE}

// The horizon's radius, and the inner arc's, whose center sits a little lower.
const float R = 0.382;
const float INNER_R = 0.29;
const float INNER_DROP = 0.031;

// Frame units: 1 is the frame's height (or a little over its width, when it is tall), with the
// origin at the horizon's center, placed so its top sits the horizon share of the way down.
vec2 toFrame(vec2 p) {
  // The whole composition at 1.15 of the frame's height, so the arcs fill more of it. A narrow
  // frame (a phone) caps it by the width, loosely enough that the arch still spans most of it.
  float unit = min(uRes.y, uRes.x * 1.1) * 1.15;
  float cy = uRes.y * (1.0 - uHorizon) - R * unit;
  return vec2(p.x - 0.5 * uRes.x, p.y - cy) / unit;
}

float band(float d, float width) {
  float x = d / width;
  return exp(-x * x);
}

// How the light falls off away from the top: k sets how fast. Gone at the horizontal.
float fromTop(float theta, float k) {
  return pow(max(cos(theta), 0.0), k);
}


struct Light {
  float glow;  // the light's exposure: 0 is none, about 5 at the brightest core
  float white; // how far the cores pale toward white, highest at the top of each arc
  float core;  // nearness to either arc's line, 0 out in the glow to 1 on it
  float ink;   // where characters stand
};

Light light(vec2 f) {
  // The intro grows the arcs up from just over half their size as their light comes up from
  // nothing.
  f /= mix(0.55, 1.0, uIntro);
  float t = uTime * 0.12 + uSeed * 1.37;
  float r = length(f);
  float theta = atan(f.x, f.y);
  float d = r - R;
  vec2 g = f + vec2(0.0, INNER_DROP);
  float ri = length(g);
  float ti = atan(g.x, g.y);
  float di = ri - INNER_R;

  // The light holds still. Each arc is a thin, sharp core that carries well down its sides,
  // under a bloom that gathers at its top. The inner arc fades sooner; a glow pools between
  // the two under the top, and fades long below the inner arc.
  Light l;
  // The cores stay thin, a touch wider at the top of each arc, and fade down its sides; the
  // top's breadth comes from the glow gathered around it.
  float outerCore = band(d, mix(0.007, 0.015, fromTop(theta, 5.0)));
  float innerCore = band(di, mix(0.007, 0.0135, fromTop(ti, 7.0)));
  l.white = outerCore * fromTop(theta, 4.0) + innerCore * fromTop(ti, 6.0) * 0.8;
  l.core = max(band(d, 0.018), band(di, 0.016));
  l.glow = 1.8 * outerCore * fromTop(theta, 1.8)
    + (1.9 * exp(-abs(d) / 0.019) + 0.4 * exp(-abs(d) / 0.038)) * fromTop(theta, 3.0)
    + 1.3 * innerCore * fromTop(ti, 3.2)
    + 1.15 * exp(-abs(di) / 0.027) * fromTop(ti, 5.0)
    // A little extra light gathered at the very top of each arc.
    + 0.7 * exp(-abs(d) / 0.028) * fromTop(theta, 11.0)
    + 0.5 * exp(-abs(di) / 0.026) * fromTop(ti, 13.0)
    + band(r - 0.31, 0.05) * fromTop(theta, 6.0) * 0.28
    + (di < 0.0 ? exp(di / 0.065) * 0.36 : 0.0) * fromTop(ti, 4.0);

  // The intro also opens the arcs from their tops: a short span first, widening down the sides.
  float span = mix(0.12, 2.0, uIntro);
  float reveal = 1.0 - smoothstep(span * 0.55, span, abs(theta));
  l.glow *= uIntro * reveal;
  l.white *= uIntro * uIntro * reveal;
  // Characters follow the light, denser where it is brighter; the faintest light has none.
  l.ink = 1.0 - exp(-l.glow * 0.6);

  // Ripples of characters that rise from the inner arc into the horizon and fade there.
  for (int i = 0; i < ${MAX_RINGS}; i++) {
    if (float(i) >= uRings) break;
    float s = fract(float(i) / uRings + t * 0.35);
    float fade = smoothstep(0.0, 0.2, s) * (1.0 - smoothstep(0.75, 1.0, s));
    vec2 h = f + vec2(0.0, INNER_DROP * (1.0 - s));
    float th = atan(h.x, h.y);
    l.ink += band(length(h) - mix(INNER_R, R, s), 0.012) * fade * fromTop(th, mix(2.5, 1.6, s)) * 0.25;
  }

  // A brightness that travels along the arcs, moving the characters only.
  l.ink *= 0.75 + 0.5 * noise(vec2(theta * 3.0 - t * 1.3 + uSeed * 5.1, r * 4.0 + t * 0.4));
  return l;
}

// The light exposed onto the background, like light on film: each channel saturates at its own
// rate, taken from the color, so a saturated orange deepens to red where dim and runs to
// yellow-white where brightest. On a light background the light darkens instead.
vec3 lightColor(float light) {
  vec3 paper = uColors[2];
  vec3 rate = (uColors[0] - paper) * (uColors[0] - paper);
  rate /= max(max(rate.r, rate.g), max(rate.b, 1e-4));
  vec3 target = dot(paper, vec3(0.2126, 0.7152, 0.0722)) < 0.5 ? vec3(1.0) : vec3(0.0);
  return paper + (target - paper) * (1.0 - exp(-light * rate));
}

void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 origin = floor(mod(uRes, uCell) * 0.5);
  vec2 cell = floor((p - origin) / uCell);
  vec2 center = (cell + 0.5) * uCell + origin;

  Light atCell = light(toFrame(center));
  float v = atCell.ink;
  vec2 fromPointer = (center - uPointer.xy) / uPointer.w;
  v += uPointer.z * 0.5 * exp(-dot(fromPointer, fromPointer));

  // Each character rerolls only now and then, on its own clock.
  float clock = floor(uTime * 0.7 + hash(cell + 7.0) * 8.0);
  float jitter = hash(cell + clock * vec2(17.0, 31.0) + uSeed * 3.0) - 0.5;
  v += jitter * uFlicker * 0.35 * smoothstep(0.05, 0.25, v);
  float level = clamp(v, 0.0, 1.0);

  // The atlas holds one cell per character, drawn at the grid's exact device size.
  float index = floor(level * (uGlyphs - 1.0) + 0.5);
  vec2 local = p - origin - cell * uCell;
  vec2 uv = vec2((index * uCell.x + local.x) / (uGlyphs * uCell.x), 1.0 - local.y / uCell.y);
  // Fewer characters where the light is weaker: each cell keeps one with a chance that rises
  // with the light, so the arcs stay dense and the glow around them scatters.
  float keep = step(hash(cell * 1.31 + uSeed * 7.0), pow(level, 1.3) * 1.9);
  float glyph = texture2D(uAtlas, uv).a * keep;

  // The light is sampled per pixel so it stays smooth. Each character is the light at its cell
  // exposed further, so it stands out of the glow where bright and stays dim where dim.
  Light here = light(toFrame(p));
  // The light behind the characters sits a little under their exposure.
  vec3 color = lightColor(here.glow * uGlow * 0.65);
  // The cores pale toward white at the top of each arc, through the hot color.
  vec3 white = mix(uColors[1], vec3(1.0), 0.25);
  color = mix(color, white, clamp(here.white * uGlow, 0.0, 1.0) * 0.4);
  // Right on the tops of the arcs the characters pale further than the light, toward white.
  vec3 ink = lightColor(atCell.glow * 1.8 + 0.1);
  ink = mix(ink, mix(uColors[1], vec3(1.0), 0.5), smoothstep(0.55, 1.0, atCell.white) * 0.6);
  // Characters out in the glow are dimmer than those on the lines.
  float strength = mix(0.3, 0.75, atCell.core);
  color = mix(color, ink, glyph * smoothstep(0.1, 0.35, level) * strength);
  gl_FragColor = vec4(color, 1.0);
}
`;

interface Atlas {
  key: string;
  texture: WebGLTexture | null;
}

/** Draws each character into its own cell of one strip, at the grid's device size. */
function uploadAtlas(frame: ShaderFrame, glyphs: string[], family: string, fontSize: number, cellW: number, cellH: number, key: string) {
  const { gl, store } = frame;
  const existing = store.atlas as Atlas | undefined;
  if (existing?.key === key) return;

  const strip = document.createElement("canvas");
  strip.width = cellW * glyphs.length;
  strip.height = cellH;
  const context = strip.getContext("2d");
  if (!context) return;
  context.font = `${fontSize * frame.dpr}px ${family}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "white";
  glyphs.forEach((glyph, index) => context.fillText(glyph, (index + 0.5) * cellW, cellH * 0.54));

  const texture = existing?.texture ?? gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, strip);
  store.atlas = { key, texture } satisfies Atlas;
}

/**
 * An arched horizon written in glowing monospace characters: arcs ripple out from the middle
 * into the horizon, and denser characters stand where the light is brighter. Drawn by one WebGL
 * fragment shader behind the children; a CSS glow of the same colors stands in before the first
 * frame and where WebGL is unavailable.
 *
 * The characters use the font from `--font-mono` (Tailwind's `font-mono`). The loop pauses
 * offscreen, in hidden tabs, when `animate` is off, and under reduced motion.
 */
export function AsciiHorizon({
  palette = "ember",
  color,
  background,
  characters = ASCII_HORIZON_CHARACTERS,
  fontSize = 15,
  glow = 1,
  rings = 4,
  flicker = 0.3,
  speed = 1,
  seed = 0,
  horizon = 0.275,
  hover = true,
  animate = true,
  intro = 2.4,
  className,
  style,
  children,
  ref,
  ...props
}: AsciiHorizonProps) {
  const fontsRef = useRef(0);

  const preset = ASCII_HORIZON_PALETTES[palette] ?? ASCII_HORIZON_PALETTES.ember;
  const ink = color ?? preset.color;
  const hot = color ? hotOf(color) : (preset.hot ?? hotOf(preset.color));
  const paper = background ?? preset.background;
  const colors = useMemo(() => [ink, hot, paper], [ink, hot, paper]);

  const glyphs = useMemo(() => {
    const list = Array.from(characters).slice(0, MAX_GLYPHS);
    return list.length >= 2 ? list : Array.from(ASCII_HORIZON_CHARACTERS);
  }, [characters]);

  const { rootRef, canvasRef, probeRef, control } = useShaderBackground({
    fragment: FRAGMENT,
    colors,
    animate,
    speed,
    hover,
    intro,
    draw(frame) {
      const { gl, uniform, dpr } = frame;
      const size = finite(fontSize, 15, 4, 64);
      const cellW = Math.max(2, Math.round(size * ADVANCE * dpr));
      const cellH = Math.max(2, Math.round(size * LINE * dpr));
      // The probe carries `font-mono`, so it reads the `--font-mono` family in effect here.
      const family = getComputedStyle(frame.probe).fontFamily || "monospace";
      uploadAtlas(frame, glyphs, family, size, cellW, cellH, [glyphs.join(""), family, size, cellW, cellH, fontsRef.current].join("|"));

      const atlas = frame.store.atlas as Atlas | undefined;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlas?.texture ?? null);
      gl.uniform1i(uniform("uAtlas"), 0);
      gl.uniform2f(uniform("uCell"), cellW, cellH);
      gl.uniform1f(uniform("uGlyphs"), glyphs.length);
      gl.uniform3fv(uniform("uColors"), new Float32Array(frame.colors.flat()));
      gl.uniform1f(uniform("uGlow"), finite(glow, 1, 0, 3));
      gl.uniform1f(uniform("uRings"), Math.round(finite(rings, 4, 0, MAX_RINGS)));
      gl.uniform1f(uniform("uFlicker"), finite(flicker, 0.3, 0, 1));
      gl.uniform1f(uniform("uSeed"), finite(seed, 0, -1e4, 1e4));
      gl.uniform4f(uniform("uPointer"), frame.pointer[0], frame.pointer[1], frame.pointer[2], HOVER_RADIUS * dpr);
      gl.uniform1f(uniform("uIntro"), frame.intro);
      gl.uniform1f(uniform("uHorizon"), finite(horizon, 0.275, -1, 1.5));
    },
    dispose(gl, store) {
      const atlas = store.atlas as Atlas | undefined;
      if (atlas?.texture) gl.deleteTexture(atlas.texture);
    },
  });
  const mergedRef = useMergedRefs(ref, rootRef);

  // A web font that finishes loading after the first frame redraws the characters in it.
  useEffect(() => {
    let active = true;
    document.fonts?.ready.then(() => {
      if (!active) return;
      fontsRef.current += 1;
      control.current?.redraw();
    });
    return () => {
      active = false;
    };
  }, [control]);

  return (
    <div
      {...props}
      ref={mergedRef}
      data-slot="ascii-horizon"
      data-palette={color || background ? "custom" : palette}
      data-animate={animate ? "true" : "false"}
      className={cn(asciiHorizonVariants(), className)}
      style={{
        backgroundColor: paper,
        "--ascii-horizon-fallback": `radial-gradient(ellipse 42% 48% at 50% 42%, color-mix(in oklab, ${ink} 30%, transparent), transparent 72%)`,
        ...style,
      } as CSSProperties}
    >
      <canvas ref={canvasRef} aria-hidden="true" data-slot="ascii-horizon-canvas" className={asciiHorizonCanvasVariants()} />
      <span ref={probeRef} hidden className="font-mono" />
      {children}
    </div>
  );
}
