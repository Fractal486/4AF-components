"use client";

import { useEffect, useRef, type RefObject } from "react";
import { duration } from "./motion";
import { prefersReducedMotion, subscribeReducedMotion } from "./reduced-motion";

/** The device pixel ratio cap: past 2 a full-frame shader costs more than it shows. */
export const SHADER_MAX_DPR = 2;

const VERTEX = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

/**
 * GLSL shared by the backgrounds: an integer lattice hash and value noise built on it. The
 * permutation polynomial keeps every value an integer below 2^24, which a float holds exactly,
 * so the cells on both sides of a lattice line hash a shared corner identically and the noise
 * never breaks into seams as it drifts.
 */
export const SHADER_NOISE = `
float permute(float x) { return mod((34.0 * x + 1.0) * x, 289.0); }
float hash(vec2 p) {
  p = mod(floor(p + 0.5), 289.0);
  return permute(permute(p.x) + p.y) / 289.0;
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
`;

export type ShaderColor = [number, number, number];

/** What a draw callback gets each frame. Uniforms are set by the callback; the hook draws. */
export interface ShaderFrame {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  /** A cached uniform location. */
  uniform(name: string): WebGLUniformLocation | null;
  /** The canvas size in device pixels. */
  width: number;
  height: number;
  dpr: number;
  /** Animation clock in seconds, advanced by `speed` while playing. */
  time: number;
  /** The intro's eased progress: 0 at its start, 1 at rest (and whenever there is no intro). */
  intro: number;
  /** The `colors` option resolved to sRGB, 0–1. */
  colors: ShaderColor[];
  /** Pointer x and y in device pixels (WebGL's bottom-left origin), and its eased 0–1 strength. */
  pointer: ShaderColor;
  /** The hidden probe element inside the root, for reading computed styles. */
  probe: HTMLElement;
  /** Scratch space for this GL context (textures, cache keys). It is dropped when the context is lost. */
  store: Record<string, unknown>;
}

export interface ShaderBackgroundOptions {
  /** A WebGL 1 fragment shader. It receives `uniform vec2 uRes` (device pixels) and `uniform float uTime`. */
  fragment: string;
  /** CSS colors to resolve; `var()` and relative colors follow theme switches. */
  colors: readonly string[];
  animate: boolean;
  speed: number;
  hover: boolean;
  /** Seconds for the intro on first show. 0 skips it, as do reduced motion and `animate` off. */
  intro?: number;
  /** Sets the frame's uniforms. Read the latest props here; it is never stale. */
  draw(frame: ShaderFrame): void;
  /** Releases what `draw` kept in the store when the renderer is torn down. */
  dispose?(gl: WebGLRenderingContext, store: Record<string, unknown>): void;
}

export interface ShaderBackgroundControl {
  /** Draws a new frame, for changes the hook cannot see (fonts loading). */
  redraw(): void;
}

export interface ShaderBackground {
  /** Attach to the root element; the canvas is sized to it and it receives the pointer. */
  rootRef: RefObject<HTMLDivElement | null>;
  /** Attach to the canvas, a child of the root. */
  canvasRef: RefObject<HTMLCanvasElement | null>;
  /** Attach to a hidden span inside the root; colors are resolved through it. */
  probeRef: RefObject<HTMLSpanElement | null>;
  control: RefObject<ShaderBackgroundControl | null>;
}

interface Renderer {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  uniform(name: string): WebGLUniformLocation | null;
  store: Record<string, unknown>;
  dispose(): void;
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function createRenderer(canvas: HTMLCanvasElement, source: string): Renderer | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false });
  } catch {
    return null;
  }
  if (!gl) return null;

  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, source);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // One triangle that covers the viewport.
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const locations = new Map<string, WebGLUniformLocation | null>();
  const context = gl;
  return {
    gl,
    program,
    store: {},
    uniform(name) {
      if (!locations.has(name)) locations.set(name, context.getUniformLocation(program, name));
      return locations.get(name) ?? null;
    },
    dispose() {
      context.deleteBuffer(buffer);
      context.deleteProgram(program);
      context.deleteShader(vertex);
      context.deleteShader(fragment);
    },
  };
}

/** Resolves any CSS color, `var()` and `color-mix()` included, to sRGB through a probe and a 1×1 canvas. */
export function resolveShaderColors(probe: HTMLElement, colors: readonly string[]): ShaderColor[] {
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  return colors.map((color) => {
    probe.style.color = color;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = "black";
    context.fillStyle = getComputedStyle(probe).color;
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255];
  });
}

/** Clamps a number prop, falling back when it is not finite. */
export function finite(value: number, fallback: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/**
 * Runs a full-frame fragment shader on a canvas behind a root element. It owns the loop and
 * everything around it: sizing to the root, colors resolved through a probe element and again
 * on theme changes, a pointer whose strength eases over `duration.slow`, and a lost context
 * falling back until the browser restores it.
 *
 * The root gets `data-renderer` (`"webgl"` or `"fallback"`) and `data-state` (`"playing"` or
 * `"paused"`); the canvas gets `data-ready` after its first frame. The loop runs only while
 * `animate` is on (or the intro is still playing), the root is onscreen, the tab is visible,
 * and reduced motion is off; otherwise one still frame is drawn, and redrawn when the pointer
 * moves. The intro plays once per mount.
 */
export function useShaderBackground(options: ShaderBackgroundOptions): ShaderBackground {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const optionsRef = useRef(options);
  const controlRef = useRef<(ShaderBackgroundControl & { recolor(): void }) | null>(null);
  const colorsKey = options.colors.join("|");

  // The loop reads the latest options from here, so prop changes never rebuild the renderer.
  useEffect(() => {
    optionsRef.current = options;
    controlRef.current?.redraw();
  });

  useEffect(() => {
    controlRef.current?.recolor();
  }, [colorsKey]);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const probe = probeRef.current;
    if (!root || !canvas || !probe) return;
    const source = optionsRef.current.fragment;

    let renderer = createRenderer(canvas, source);
    root.dataset.renderer = renderer ? "webgl" : "fallback";

    let resolved = resolveShaderColors(probe, optionsRef.current.colors);
    let dpr = 1;
    let time = 0;
    let last = 0;
    let frame = 0;
    let visible = true;
    let pageVisible = document.visibilityState !== "hidden";
    let reduced = prefersReducedMotion();

    // The intro runs once, on real seconds, eased out. A still frame skips it.
    const introLength = finite(optionsRef.current.intro ?? 0, 0, 0, 30);
    let introElapsed = 0;
    let introDone = introLength === 0 || reduced || !optionsRef.current.animate;
    const introProgress = () => {
      if (introDone) return 1;
      const progress = Math.min(1, introElapsed / introLength);
      if (progress >= 1) introDone = true;
      return 1 - (1 - progress) ** 3;
    };

    let pointerX = 0;
    let pointerY = 0;
    let pointerInside = false;
    let pointerLevel = 0;
    const pointerTarget = () => (pointerInside && optionsRef.current.hover ? 1 : 0);

    const playing = () =>
      renderer !== null && (optionsRef.current.animate || !introDone) && !reduced && visible && pageVisible;
    const easing = () => renderer !== null && visible && pageVisible && pointerLevel !== pointerTarget();

    const paint = () => {
      if (!renderer || resolved.length === 0) return;
      const { gl } = renderer;
      gl.useProgram(renderer.program);
      gl.uniform2f(renderer.uniform("uRes"), canvas.width, canvas.height);
      gl.uniform1f(renderer.uniform("uTime"), time);
      optionsRef.current.draw({
        gl,
        program: renderer.program,
        uniform: renderer.uniform,
        width: canvas.width,
        height: canvas.height,
        dpr,
        time,
        intro: introProgress(),
        colors: resolved,
        pointer: [pointerX, pointerY, pointerLevel],
        probe,
        store: renderer.store,
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.ready = "";
    };

    const tick = (now: number) => {
      frame = 0;
      if (last) {
        const seconds = Math.min(now - last, 100) / 1000;
        if (playing() && optionsRef.current.animate) time += seconds * finite(optionsRef.current.speed, 1, 0, 10);
        if (!introDone) introElapsed += seconds;
        const target = pointerTarget();
        pointerLevel = reduced ? target : pointerLevel + (target - pointerLevel) * (1 - Math.exp((-3 * seconds) / duration.slow));
        if (Math.abs(target - pointerLevel) < 0.002) pointerLevel = target;
      }
      last = now;
      paint();
      root.dataset.state = playing() ? "playing" : "paused";
      if (playing() || easing()) frame = requestAnimationFrame(tick);
    };

    const redraw = () => {
      if (reduced || !optionsRef.current.animate) introDone = true;
      root.dataset.state = playing() ? "playing" : "paused";
      if (frame || !renderer) return;
      last = 0;
      frame = requestAnimationFrame(tick);
    };

    const recolor = () => {
      resolved = resolveShaderColors(probe, optionsRef.current.colors);
      redraw();
    };

    const resize = () => {
      const { width, height } = root.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, SHADER_MAX_DPR);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      renderer?.gl.viewport(0, 0, canvas.width, canvas.height);
      redraw();
    };

    const teardown = () => {
      if (!renderer) return;
      optionsRef.current.dispose?.(renderer.gl, renderer.store);
      renderer.dispose();
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(frame);
      frame = 0;
      renderer = null;
      root.dataset.renderer = "fallback";
      delete canvas.dataset.ready;
      redraw();
    };
    const onContextRestored = () => {
      renderer = createRenderer(canvas, source);
      root.dataset.renderer = renderer ? "webgl" : "fallback";
      resize();
    };

    // The pointer is followed across the whole document and tested against the background's
    // bounds, so the light follows it over children and over anything layered on top. Touch
    // has no hover; a finger would leave the light behind wherever it lifted.
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const rect = canvas.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      if (!inside && !pointerInside) return;
      const scale = rect.width > 0 ? canvas.width / rect.width : 1;
      pointerX = (event.clientX - rect.left) * scale;
      pointerY = canvas.height - (event.clientY - rect.top) * scale;
      pointerInside = inside;
      if (optionsRef.current.hover) redraw();
    };
    const onPointerLeave = () => {
      if (!pointerInside) return;
      pointerInside = false;
      if (optionsRef.current.hover) redraw();
    };
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    controlRef.current = { redraw, recolor };
    resize();

    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    resizeObserver?.observe(root);

    const intersection = typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(([entry]) => {
        visible = entry?.isIntersecting ?? true;
        redraw();
      });
    intersection?.observe(root);

    const onVisibility = () => {
      pageVisible = document.visibilityState !== "hidden";
      redraw();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const unsubscribeMotion = subscribeReducedMotion(() => {
      reduced = prefersReducedMotion();
      redraw();
    });

    // `var(--token)` colors change with the theme, which a class or attribute switches.
    const themeObserver = new MutationObserver(recolor);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });

    return () => {
      cancelAnimationFrame(frame);
      controlRef.current = null;
      resizeObserver?.disconnect();
      intersection?.disconnect();
      themeObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      unsubscribeMotion();
      document.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      teardown();
      delete canvas.dataset.ready;
    };
  }, []);

  return { rootRef, canvasRef, probeRef, control: controlRef };
}
