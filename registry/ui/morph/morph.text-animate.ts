/** Easing, springs, FLIP measurement, DOM reconciliation, ligature detection, and the enter/exit/persist animations. */
import { ATTR_EXITING, ATTR_ID, ATTR_ITEM, ATTR_KIND, ATTR_SLOT, ATTR_SR, ATTR_TEXT, BASE_DEFAULTS, type Segment } from "./morph.text-shared";
import type { MotionContext, RunContext } from "./morph.text-diff";

/**
 * Evaluating a CSS easing in JS, so an interrupted animation can be asked how
 * fast it was travelling at the moment it was replaced. Only the forms the
 * library can hand out are understood; anything else returns null, and the
 * caller falls back to starting the next animation from rest.
 */

export type EasingFn = (t: number) => number;

const KEYWORDS: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
};

const axis = (p1: number, p2: number, t: number) => {
  const u = 1 - t;
  return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t;
};

function cubicBezier(x1: number, y1: number, x2: number, y2: number): EasingFn {
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i += 1) {
      const mid = (lo + hi) / 2;
      if (axis(x1, x2, mid) < t) lo = mid;
      else hi = mid;
    }
    return axis(y1, y2, (lo + hi) / 2);
  };
}

/** Positions left out are spread evenly between the nearest given ones. */
function fillStops(stops: (number | null)[]): number[] {
  const filled = [...stops];
  if (filled[0] === null || filled[0] === undefined) filled[0] = 0;
  if (filled[filled.length - 1] === null) filled[filled.length - 1] = 1;

  for (let i = 1; i < filled.length; i += 1) {
    if (filled[i] !== null) continue;
    let next = i;
    while (filled[next] === null) next += 1;
    const start = filled[i - 1]!;
    const step = (filled[next]! - start) / (next - i + 1);
    for (let j = i; j < next; j += 1) filled[j] = start + step * (j - i + 1);
  }

  // Monotonic, so a segment can never span backwards.
  return filled.map((stop, i, all) =>
    i === 0 ? stop! : Math.max(stop!, all[i - 1]!),
  ) as number[];
}

function linearEasing(body: string): EasingFn | null {
  const values: number[] = [];
  const stops: (number | null)[] = [];

  for (const part of body.split(",")) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    const value = Number(tokens[0]);
    if (!Number.isFinite(value)) return null;

    const percents = tokens.slice(1);
    if (percents.length > 2) return null;
    if (percents.length === 0) {
      values.push(value);
      stops.push(null);
      continue;
    }
    // Two stops hold the value across the span between them.
    for (const percent of percents) {
      if (!percent.endsWith("%")) return null;
      const stop = Number(percent.slice(0, -1));
      if (!Number.isFinite(stop)) return null;
      values.push(value);
      stops.push(stop / 100);
    }
  }

  if (values.length < 2) return null;
  const positions = fillStops(stops);

  return (t) => {
    if (t <= positions[0]!) return values[0]!;
    const last = positions.length - 1;
    if (t >= positions[last]!) return values[last]!;

    let i = 0;
    while (i < last && positions[i + 1]! < t) i += 1;
    const span = positions[i + 1]! - positions[i]!;
    if (span === 0) return values[i + 1]!;
    return (
      values[i]! + ((values[i + 1]! - values[i]!) * (t - positions[i]!)) / span
    );
  };
}

export function parseEasing(ease: string): EasingFn | null {
  const value = ease.trim().toLowerCase();

  const keyword = KEYWORDS[value];
  if (keyword) return cubicBezier(...keyword);

  const bezier = /^cubic-bezier\(([^)]*)\)$/.exec(value);
  if (bezier) {
    const n = bezier[1]!.split(",").map((part) => Number(part.trim()));
    if (n.length !== 4 || n.some((v) => !Number.isFinite(v))) return null;
    return cubicBezier(n[0]!, n[1]!, n[2]!, n[3]!);
  }

  const linear = /^linear\(([^)]*)\)$/.exec(value);
  if (linear) return linearEasing(linear[1]!);

  return null;
}

const H = 1e-4;

/** Progress per unit of normalised time. Forward, so a knot reports the segment ahead. */
export function slopeAt(easing: EasingFn, t: number): number {
  const a = Math.min(Math.max(t, 0), 1 - H);
  return (easing(a + H) - easing(a)) / H;
}

export interface SpringParams {
  stiffness?: number;
  damping?: number;
  mass?: number;
  precision?: number;
}

export interface SpringResult {
  easing: string;
  duration: number;
}

function springPosition(t: number, omega0: number, zeta: number): number {
  if (zeta < 1) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    return (
      1 -
      Math.exp(-zeta * omega0 * t) *
        (Math.cos(omegaD * t) +
          ((zeta * omega0) / omegaD) * Math.sin(omegaD * t))
    );
  }

  // Overdamped (includes near-critically-damped)
  const s = Math.sqrt(zeta * zeta - 1);
  const r1 = -omega0 * (zeta + s);
  const r2 = -omega0 * (zeta - s);
  const B = -r1 / (r2 - r1);
  const A = 1 - B;
  return 1 - A * Math.exp(r1 * t) - B * Math.exp(r2 * t);
}

function computeDuration(
  omega0: number,
  zeta: number,
  precision: number,
): number {
  const step = 0.001;
  const maxDuration = 10;
  let settledSince = 0;

  for (let t = 0; t < maxDuration; t += step) {
    if (Math.abs(springPosition(t, omega0, zeta) - 1) > precision) {
      settledSince = 0;
    } else {
      settledSince += step;
      if (settledSince > 0.1) {
        return Math.ceil((t - settledSince + step) * 1000);
      }
    }
  }

  return Math.ceil(maxDuration * 1000);
}

// `animate()` throws on an easing the engine can't parse — `linear()` needs Chrome 113 / Safari 17.2.
function isSupportedEasing(ease: string): boolean {
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function") {
    return true;
  }
  return CSS.supports("transition-timing-function", ease);
}

export function resolveEase(
  ease: string | SpringParams,
  fallbackDuration: number,
): { ease: string; duration: number } {
  const { easing, duration } =
    typeof ease === "object"
      ? spring(ease)
      : { easing: ease, duration: fallbackDuration };
  return {
    ease: isSupportedEasing(easing) ? easing : BASE_DEFAULTS.ease,
    duration,
  };
}

const cache = new Map<string, SpringResult>();

export function spring(params?: SpringParams): SpringResult {
  const {
    stiffness = 100,
    damping = 10,
    mass = 1,
    precision = 0.001,
  } = params ?? {};

  const key = `${stiffness}:${damping}:${mass}:${precision}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const omega0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));

  const duration = computeDuration(omega0, zeta, precision);
  const numPoints = Math.min(100, Math.max(32, Math.round(duration / 15)));

  const points: string[] = [];
  for (let i = 0; i < numPoints; i++) {
    const t = (i / (numPoints - 1)) * (duration / 1000);
    const value = i === numPoints - 1 ? 1 : springPosition(t, omega0, zeta);
    points.push(Math.round(value * 10000) / 10000 + "");
  }

  // Trim trailing "1" values (keep at least 2)
  while (points.length > 2 && points[points.length - 2] === "1") {
    points.splice(points.length - 2, 1);
  }

  const result: SpringResult = {
    easing: `linear(${points.join(", ")})`,
    duration,
  };

  cache.set(key, result);
  return result;
}

// A share of the morph, never a fixed length — a cap here leaves a character opaque
// and motionless for the rest of a long duration.
export function fadeDuration(duration: number, fraction: number): number {
  return duration * fraction;
}

export function parseTranslate(
  element: HTMLElement,
  style: CSSStyleDeclaration = getComputedStyle(element),
): {
  tx: number;
  ty: number;
} {
  return parseTransform(style.transform);
}

function parseTransform(transform: string): { tx: number; ty: number } {
  if (!transform || transform === "none") return { tx: 0, ty: 0 };
  const match = transform.match(/matrix\(([^)]+)\)/);
  if (!match) return { tx: 0, ty: 0 };
  const v = match[1]!.split(",").map(Number);
  return { tx: v[4] || 0, ty: v[5] || 0 };
}

// The box a `width`/`height` write means. `getBoundingClientRect` is the visual box, so
// a rotated or scaled ancestor inflates it — and the container transition writes what it
// measures straight back, compounding every morph.
export function layoutSize(
  element: HTMLElement,
  style: CSSStyleDeclaration = getComputedStyle(element),
): {
  width: number;
  height: number;
} {
  const width = parseFloat(style.width);
  const height = parseFloat(style.height);
  if (Number.isNaN(width) || Number.isNaN(height)) {
    const rect = element.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }
  return { width, height };
}

export const ARRIVE: FillMode = "backwards"; // Ends where the element rests, so nothing need hold — a finished `both` lingers, and every getAnimations() sorts it.

export type AnimationState = { tx: number; ty: number; opacity: number };

/** Snapshot numeric values before writes; computed-style objects themselves remain live. */
export function readAnimationState(element: HTMLElement): AnimationState {
  const style = getComputedStyle(element);
  const { tx, ty } = parseTransform(style.transform);
  const opacity = parseFloat(style.opacity);
  return { tx, ty, opacity: Number.isFinite(opacity) ? opacity : 1 };
}

let running: Map<Element, Animation[]> | null = null;

/** Where an element was on screen, mid-animation, when an update began. */
export type Where = {
  transform: string;
  transformOrigin: string;
  opacity: string;
};

// What's on screen is the sum of every animation; with one added on top, it isn't one pose to start from.
const stacked = (list: Animation[]) =>
  list.some((animation) => {
    const effect = animation.effect as KeyframeEffect | null;
    return !!effect?.composite && effect.composite !== "replace";
  });

/**
 * Every animation under the root, read once in an update's read phase. Asked per
 * element instead, getAnimations() recalculates style each time an animate() or
 * cancel() has dirtied it — once per item, on every update. Returns where each
 * animating element was, read here so nothing after a write has to.
 */
export function snapshotAnimations(root: HTMLElement) {
  running = new Map();
  const where = new Map<Element, Where>();
  for (const animation of root.getAnimations({ subtree: true })) {
    const target = (animation.effect as KeyframeEffect | null)?.target;
    if (!target) continue;
    const list = running.get(target);
    if (list) list.push(animation);
    else running.set(target, [animation]);
  }
  for (const [target, list] of running) {
    if (stacked(list)) continue;
    const style = getComputedStyle(target);
    where.set(target, {
      transform: style.transform,
      transformOrigin: style.transformOrigin,
      opacity: style.opacity,
    });
  }
  return where;
}

/**
 * `element.animate`, from wherever an interrupted update left it: its running motion is
 * cancelled, and the first keyframe's transform and opacity become those on screen. An
 * additive animation stacks on what's there already, so it's left as asked.
 */
export function animateFrom(
  where: Map<Element, Where>,
  element: HTMLElement,
  keyframes: Keyframe[] | PropertyIndexedKeyframes,
  options: KeyframeAnimationOptions = {},
  // How far the element's layout moved since then: where it was is that much further off now.
  shift?: { x: number; y: number },
): Animation {
  const at = where.get(element);
  const additive = options.composite && options.composite !== "replace";
  // Lists per property (`{ opacity: [0, 1] }`) have no one first keyframe to rewrite.
  const indexed =
    !Array.isArray(keyframes) && Object.values(keyframes).some(Array.isArray);
  if (!at || additive || indexed) return element.animate(keyframes, options);
  const list = (
    Array.isArray(keyframes) ? keyframes : [keyframes as Keyframe]
  ).map((frame) => ({ ...frame }));
  const touches = new Set(list.flatMap((frame) => Object.keys(frame)));
  for (const timing of ["offset", "easing", "composite"])
    touches.delete(timing);
  // Only what this motion takes over: a slide under a colour change carries on. And script
  // animations only, since a cancelled CSS animation stays cancelled and a style's own loop would die.
  for (const running of animationsOf(element)) {
    if ("animationName" in running || "transitionProperty" in running) continue;
    const effect = running.effect as KeyframeEffect | null;
    const its = effect?.getKeyframes().flatMap((frame) => Object.keys(frame));
    if (its?.some((key) => touches.has(key))) running.cancel();
  }
  // A lone keyframe, or one that starts later, is where it goes: where it was comes first.
  const first = list[0]!;
  const lone = list.length === 1 && first.offset !== 0;
  if (lone || (first.offset ?? 0) > 0) list.unshift({ offset: 0 });
  const from = list[0]!;
  if (list.some((frame) => "transform" in frame)) {
    const moved = shift && (shift.x || shift.y);
    const was = at.transform === "none" ? "" : at.transform;
    from.transform = moved
      ? `translate(${shift.x}px, ${shift.y}px) ${was}`.trim()
      : at.transform;
    from.transformOrigin = at.transformOrigin;
  }
  if (list.some((frame) => "opacity" in frame)) from.opacity = at.opacity;
  return element.animate(list, options);
}

/** An animation started mid-update stands in for one the snapshot already holds, so it is cancelled with the rest. */
export function trackAnimation(element: Element, animation: Animation) {
  if (!running) return;
  const list = running.get(element);
  if (list) list.push(animation);
  else running.set(element, [animation]);
}

/** Hands back the snapshot, for the update to carry across a batch's other instances. */
export function releaseAnimations() {
  const held = running;
  running = null;
  return held;
}

export function holdAnimations(held: Map<Element, Animation[]> | null) {
  running = held;
}

/** An element's animations, from the update's snapshot while one is held. */
export function animationsOf(element: Element): Animation[] {
  return running ? (running.get(element) ?? []) : element.getAnimations();
}

export function cancelAll(element: Element) {
  animationsOf(element).forEach((animation) => animation.cancel());
}

/** Accept a snapshot from the same update's read phase to avoid interleaving reads and writes. */
export function cancelAnimations(
  element: HTMLElement,
  previous = readAnimationState(element),
): AnimationState {
  cancelAll(element);
  return previous;
}

type PendingTransition = {
  stop: () => void;
  /** Read before the abort, while the animations are still running. */
  snapshot: () => { width: AxisState; height: AxisState };
};

type Axis = {
  anim: Animation;
  from: number;
  to: number;
  easing: string;
  /** The curve actually in effect, carry included. */
  curve: EasingFn | null;
  /** When the curve notionally began, so elapsed survives a resume. */
  startedAt: number;
};

/** An axis mid-flight: where it was headed, how far it got, how fast it was going. */
type AxisState = {
  from: number;
  to: number;
  easing: string;
  curve: EasingFn | null;
  /** null once settled or cancelled — nothing to resume or carry. */
  elapsed: number | null;
  velocity: number;
};

// Normalised velocity is distance-relative, so a near-zero distance would launch the
// box across the screen. These bound that, and the overshoot the carry can produce.
const CARRY_MAX = 8;
const CARRY_OVERSHOOT = 0.1;
const CARRY_MIN_DELTA = 0.5;

// Measurement noise, not a moved target.
const SAME_TARGET = 0.5;

/**
 * Not `anim.currentTime`: a fresh animation is play-pending with an unresolved start
 * time, so seeking it sets a hold time that reads back unchanged until it is ready on
 * the next frame. Resuming once a frame lands exactly on that boundary, and elapsed
 * would stop accumulating — the box would sit still while the curve was replaced.
 */
const now = () => performance.now();

/**
 * The author's curve, leaving at the speed the box is already travelling.
 *
 * A morph arriving mid-transition restarts the curve at t=0, so a fast run of them
 * only ever plays each curve's opening sliver — the box crawls while the value races
 * ahead. Adding `k · t(1-t)^m` fixes the start slope to the carried velocity without
 * moving either endpoint; `m` narrows as `k` grows, holding the peak inside
 * CARRY_OVERSHOOT. Momentum is only ever added, never subtracted: a curve that starts
 * faster than the box was moving is the author's business, and slowing it to match
 * would make a value that had settled start sluggishly.
 */
export function carry(
  base: EasingFn,
  normalisedVelocity: number,
): { curve: EasingFn; k: number } {
  // `Math.max(0, NaN)` is NaN and `NaN <= 0` is false, so the guard has to be positive.
  const k = Math.max(
    0,
    Math.min(CARRY_MAX, normalisedVelocity) - slopeAt(base, 0),
  );
  if (!(k > 0)) return { curve: base, k: 0 };

  const bump = Math.max(3, Math.ceil(k / (Math.E * CARRY_OVERSHOOT)) - 1);
  return {
    curve: (t) => (t >= 1 ? 1 : base(t) + k * t * Math.pow(1 - t, bump)),
    k,
  };
}

/** Sampled fine enough that a segment is shorter than a frame at 120Hz. */
export function sampleEasing(curve: EasingFn, duration: number): string {
  const points = Math.min(120, Math.max(32, Math.round(duration / 8)));
  const values: string[] = [];
  for (let i = 0; i < points; i += 1) {
    const t = i / (points - 1);
    const value = i === points - 1 ? 1 : curve(t);
    values.push(`${Math.round(value * 10000) / 10000}`);
  }
  return `linear(${values.join(", ")})`;
}

function animateAxis(
  element: HTMLElement,
  property: "width" | "height",
  from: number,
  to: number,
  previous: AxisState | undefined,
  duration: number,
  ease: string,
  base: EasingFn | null,
): Axis {
  const run = (
    from: number,
    to: number,
    easing: string,
    curve: EasingFn | null,
    seek?: number,
  ): Axis => {
    const anim = element.animate(
      [{ [property]: `${from}px` }, { [property]: `${to}px` }],
      { duration, easing, fill: "both" },
    );
    if (seek !== undefined) anim.currentTime = seek;
    return { anim, from, to, easing, curve, startedAt: now() - (seek ?? 0) };
  };

  /**
   * The target has not moved, so the curve already in flight is still the right one —
   * resumed at the phase it had reached rather than started over. A value updated
   * faster than the morph settles restarts this every frame, and a curve that is slow
   * to leave never gets past its opening sliver: the box crawls while the text races
   * ahead. Nothing to carry here, because nothing was interrupted.
   */
  if (
    previous &&
    previous.elapsed !== null &&
    Math.abs(previous.to - to) < SAME_TARGET
  ) {
    return run(
      previous.from,
      previous.to,
      previous.easing,
      previous.curve,
      previous.elapsed,
    );
  }

  const delta = to - from;
  let easing = ease;
  let curve = base;

  if (base && Math.abs(delta) > CARRY_MIN_DELTA) {
    const carried = carry(base, ((previous?.velocity ?? 0) * duration) / delta);
    if (carried.k > 0) {
      curve = carried.curve;
      easing = sampleEasing(carried.curve, duration);
    }
  }

  return run(from, to, easing, curve);
}

function axisState(axis: Axis, duration: number): AxisState {
  // A cancelled animation has nothing left to resume or carry, and reads back as null.
  const gone = axis.anim.currentTime === null;
  const run = now() - axis.startedAt;
  const settled = gone || !Number.isFinite(run) || run >= duration || run < 0;
  const elapsed = settled ? null : run;

  return {
    from: axis.from,
    to: axis.to,
    easing: axis.easing,
    curve: axis.curve,
    elapsed,
    velocity:
      elapsed === null || !axis.curve
        ? 0
        : ((axis.to - axis.from) * slopeAt(axis.curve, elapsed / duration)) /
          duration,
  };
}

const pending = new WeakMap<HTMLElement, PendingTransition>();

function inFlight(element: HTMLElement) {
  return pending.get(element)?.snapshot();
}

/**
 * Releases the size to the author's CSS rather than pinning it to `auto` — an inline
 * style outranks a stylesheet, so `auto` would override the page for good and a root
 * set to `width: 100%` would shrink to its content on the first morph.
 */
function restoreSize(element: HTMLElement) {
  element.style.width = "";
  element.style.height = "";
  element.style.transitionProperty = "";
}

// A running transition's `fill: "both"` outranks inline styles, so stop it first.
export function abortContainerTransition(element: HTMLElement) {
  const entry = pending.get(element);
  if (!entry) return;
  pending.delete(element);
  entry.stop();
}

export function isContainerSettling(element: HTMLElement) {
  return pending.has(element);
}

export function clearContainerTransition(element: HTMLElement) {
  const entry = pending.get(element);
  if (entry) {
    pending.delete(element);
    entry.stop();
  }
  restoreSize(element);
}

export function transitionContainerSize(
  element: HTMLElement,
  oldWidth: number,
  oldHeight: number,
  duration: number,
  ease: string,
) {
  const resize = releaseContainerSize(element, oldWidth, oldHeight);
  if (resize)
    resizeContainer(element, resize, layoutSize(element), duration, ease);
}

type ContainerResize = {
  oldWidth: number;
  oldHeight: number;
  previous: ReturnType<typeof inFlight>;
};

/** The write half: frees the size for the read that follows, or null when there is nothing to animate. */
export function releaseContainerSize(
  element: HTMLElement,
  oldWidth: number,
  oldHeight: number,
): ContainerResize | null {
  // Read before the abort, off the curves the box is still riding.
  const previous = inFlight(element);
  abortContainerTransition(element);

  if (oldWidth === 0 || oldHeight === 0) {
    restoreSize(element);
    return null;
  }

  // WAAPI drives the size instead, sharing a start time with the items. Cleared, not
  // set to `auto`, so what gets measured is the size the author's CSS asks for.
  element.style.transitionProperty = "none";
  element.style.width = "";
  element.style.height = "";
  return { oldWidth, oldHeight, previous };
}

/** Animates from the old size to the one the author's CSS gives, read once the size was released. */
export function resizeContainer(
  element: HTMLElement,
  { oldWidth, oldHeight, previous }: ContainerResize,
  { width: newWidth, height: newHeight }: { width: number; height: number },
  duration: number,
  ease: string,
) {
  const base = parseEasing(ease);

  // One per axis: each carries its own momentum, so they need their own curves.
  const width = animateAxis(
    element,
    "width",
    oldWidth,
    newWidth,
    previous?.width,
    duration,
    ease,
    base,
  );
  const height = animateAxis(
    element,
    "height",
    oldHeight,
    newHeight,
    previous?.height,
    duration,
    ease,
    base,
  );

  const stop = () => {
    width.anim.cancel();
    height.anim.cancel();
  };

  width.anim.onfinish = () => {
    pending.delete(element);
    stop();
    restoreSize(element);
  };

  pending.set(element, {
    stop,
    snapshot: () => ({
      width: axisState(width, duration),
      height: axisState(height, duration),
    }),
  });
}

// An emptied value has nothing left to size to, so the container would collapse and
// drag the exiting text with it when centred.
export function holdContainerSize(
  element: HTMLElement,
  width: number,
  height: number,
  duration: number,
) {
  abortContainerTransition(element);

  element.style.transitionProperty = "none";
  element.style.width = `${width}px`;
  element.style.height = `${height}px`;

  const timer = setTimeout(() => {
    pending.delete(element);
    restoreSize(element);
  }, duration);

  // Pinned, not animated — there is no motion to hand on.
  const held = (value: number): AxisState => ({
    from: value,
    to: value,
    easing: "linear",
    curve: null,
    elapsed: null,
    velocity: 0,
  });
  pending.set(element, {
    stop: () => clearTimeout(timer),
    snapshot: () => ({ width: held(width), height: held(height) }),
  });
}

export type Measures = {
  [key: string]: { x: number; y: number; width: number };
};

/** The root's layout axes on screen: x lands at (a, b), y at (c, d), per layout pixel. */
export type Frame = { a: number; b: number; c: number; d: number };

const IDENTITY: Frame = { a: 1, b: 0, c: 0, d: 1 };

const near = (value: number, to: number) => Math.abs(value - to) < 1e-4;

export type Placed = { x: number; y: number; w: number; h: number };

/**
 * A screen rect back in the root's own pixels, where a width or a translate means what it
 * says. A bounding box's centre is its box's centre carried across; its size is the box's
 * size through the absolute map, so that much can be solved back. Null past 45°, where it can't.
 */
export function placer(frame?: Frame): ((rect: DOMRect) => Placed) | null {
  const { a, b, c, d } = frame ?? IDENTITY;
  if (near(a, 1) && near(b, 0) && near(c, 0) && near(d, 1))
    return (rect) => ({
      x: rect.left,
      y: rect.top,
      w: rect.width,
      h: rect.height,
    });
  const det = a * d - b * c;
  const spread = Math.abs(a) * Math.abs(d) - Math.abs(b) * Math.abs(c);
  if (near(det, 0) || near(spread, 0)) return null;
  return (rect) => {
    const w = (Math.abs(d) * rect.width - Math.abs(c) * rect.height) / spread;
    const h = (Math.abs(a) * rect.height - Math.abs(b) * rect.width) / spread;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    return {
      x: (d * x - c * y) / det - w / 2,
      y: (a * y - b * x) / det - h / 2,
      w,
      h,
    };
  };
}

export function measure(element: HTMLElement, frame?: Frame): Measures {
  const children = (Array.from(element.children) as HTMLElement[]).filter(
    (child) =>
      !child.hasAttribute(ATTR_EXITING) &&
      !child.hasAttribute(ATTR_SR) &&
      !child.hasAttribute(ATTR_TEXT) &&
      child.tagName !== "BR",
  );
  return measureBoxes(element, children, frame);
}

/** As `measure`, for boxes of its own choosing — ones it would skip, too. */
export function measureBoxes(
  root: HTMLElement,
  boxes: HTMLElement[],
  frame?: Frame,
): Measures {
  const measures: Measures = {};
  // No layout to read a transform from (display: none, happy-dom) reads as on screen.
  const place = placer(frame) ?? placer()!;
  const origin = place(root.getBoundingClientRect());
  boxes.forEach((box, index) => {
    const key = box.getAttribute(ATTR_ID) || `child-${index}`;
    const at = place(box.getBoundingClientRect());
    const { tx, ty } = parseTranslate(box);
    measures[key] = {
      // Subtracting the transform keeps this subpixel, where offsets would round.
      x: at.x - origin.x - tx,
      y: at.y - origin.y - ty,
      width: at.w,
    };
  });
  return measures;
}

export function computeDelta(
  prev: Measures,
  current: Measures,
  key: string,
): { dx: number; dy: number } {
  const p = prev[key];
  const c = current[key];
  if (!p || !c) return { dx: 0, dy: 0 };
  return { dx: p.x - c.x, dy: p.y - c.y };
}

/** Nearest persisting neighbour by ID, searching backward first, then forward. */
export function findNearestAnchor(
  targetIndex: number,
  ids: string[],
  persistentIds: Set<string>,
  direction: "backward-first" | "forward-first" = "backward-first",
): string | null {
  const [firstDir, secondDir] =
    direction === "backward-first"
      ? (["backward", "forward"] as const)
      : (["forward", "backward"] as const);

  const search = (dir: "backward" | "forward"): string | null => {
    if (dir === "backward") {
      for (let j = targetIndex - 1; j >= 0; j--) {
        if (persistentIds.has(ids[j]!)) return ids[j]!;
      }
    } else {
      for (let j = targetIndex + 1; j < ids.length; j++) {
        if (persistentIds.has(ids[j]!)) return ids[j]!;
      }
    }
    return null;
  };

  return search(firstDir) ?? search(secondDir);
}

export function resolveExitingAnchors(
  oldChildren: HTMLElement[],
  exiting: Set<HTMLElement>,
  oldIds: string[],
  newIds: Set<string>,
): Map<HTMLElement, string | null> {
  const persistentOldIds = new Set(
    oldIds.filter((id, i) => newIds.has(id) && !exiting.has(oldChildren[i]!)),
  );

  const anchors = new Map<HTMLElement, string | null>();
  for (let i = 0; i < oldChildren.length; i++) {
    const child = oldChildren[i]!;
    if (!exiting.has(child)) continue;
    anchors.set(
      child,
      findNearestAnchor(i, oldIds, persistentOldIds, "forward-first"),
    );
  }

  return anchors;
}

/**
 * Where a `left`/`top` write puts the box. Not `getBoundingClientRect`, which is the
 * visual box: a rotated or scaled ancestor inflates it, and the inflated numbers are
 * then read back as layout and transformed a second time. The walk stops at the
 * container when it is positioned, and otherwise carries on to the ancestor an
 * absolute child would resolve against — the same one either way.
 */
function layoutOffset(child: HTMLElement, container: HTMLElement) {
  let x = 0;
  let y = 0;
  for (
    let node: HTMLElement | null = child;
    node && node !== container;
    node = node.offsetParent as HTMLElement | null
  ) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return { x, y };
}

/** Every element here is a fragment of the value, so all of it is aria-hidden. */
function createItem(tagName: "span" | "br", id: string): HTMLElement {
  const element = document.createElement(tagName);
  element.setAttribute(ATTR_ITEM, "");
  element.setAttribute(ATTR_ID, id);
  element.setAttribute("aria-hidden", "true");
  return element;
}

type Detached = Map<
  HTMLElement,
  {
    left: number;
    top: number;
    width: number;
    height: number;
    opacity: number;
    scale: string;
  }
>;

export function detachFromFlow(
  container: HTMLElement,
  elements: HTMLElement[],
) {
  placeDetached(elements, readDetached(container, elements));
}

/** Where each exit stands, read before anything is written. */
export function readDetached(
  container: HTMLElement,
  elements: HTMLElement[],
): Detached {
  const snapshots: Detached = new Map();
  const frame = elements.length ? container.getBoundingClientRect() : null;
  const box = frame && layoutSize(container);
  // Undistorted, the screen is layout: unlike offsets, it keeps the fraction, so a box leaves from exactly where it stood.
  const flat =
    !!frame &&
    !!box &&
    Math.abs(frame.width - box.width) < 0.5 &&
    Math.abs(frame.height - box.height) < 0.5;
  for (const child of elements) {
    if (child.tagName === "BR") continue;
    // Where the box had got to, so an interrupt does not jump: the translation goes
    // into left/top, the rest of the transform stays on as the exit's starting point.
    const style = getComputedStyle(child);
    const { tx, ty } = parseTranslate(child, style);
    const { width, height } = layoutSize(child, style);
    const rect = flat ? child.getBoundingClientRect() : null;
    const { x, y } =
      rect &&
      !withoutTranslation(style.transform) &&
      Math.abs(rect.width - width) < 0.5 &&
      Math.abs(rect.height - height) < 0.5
        ? {
            x: rect.left - frame!.left - container.clientLeft - tx,
            y: rect.top - frame!.top - container.clientTop - ty,
          }
        : layoutOffset(child, container);
    const opacity = parseFloat(style.opacity);
    // `left`/`top` place the margin edge and offsets measure the border edge, so a margin would shift it.
    snapshots.set(child, {
      left: x + tx - (parseFloat(style.marginLeft) || 0),
      top: y + ty - (parseFloat(style.marginTop) || 0),
      width,
      height,
      // A word caught mid-arrival is still transparent; `|| 1` would flash it in.
      opacity: Number.isFinite(opacity) ? opacity : 1,
      scale: withoutTranslation(style.transform),
    });
  }
  return snapshots;
}

/** Takes the exits out of the flow, pinned where `readDetached` found them. */
export function placeDetached(
  elements: HTMLElement[],
  snapshots: Detached,
  // A lingering box's exit is already running; cancelling it would cut it short.
  cancel = true,
) {
  // Only once every exit is read: a cancel dirties style, and the next read would recompute it.
  if (cancel) {
    for (const child of snapshots.keys()) cancelAll(child);
  }

  // BRs can't be animated, so they leave the flow before reconciliation.
  for (let i = elements.length - 1; i >= 0; i--) {
    if (elements[i]!.tagName === "BR") {
      elements[i]!.remove();
      elements.splice(i, 1);
    }
  }

  elements.forEach((child) => {
    const snap = snapshots.get(child)!;
    child.setAttribute(ATTR_EXITING, "");
    child.style.position = "absolute";
    child.style.pointerEvents = "none";
    child.style.left = `${snap.left}px`;
    child.style.top = `${snap.top}px`;
    child.style.width = `${snap.width}px`;
    child.style.height = `${snap.height}px`;
    child.style.opacity = String(snap.opacity);
    child.style.transform = snap.scale;
  });
}

function withoutTranslation(transform: string): string {
  const match = /^matrix\(([^)]+)\)$/.exec(transform);
  if (!match) return "";
  const [a, b, c, d] = match[1]!.split(",").map(Number);
  return a === 1 && b === 0 && c === 0 && d === 1
    ? ""
    : `matrix(${a}, ${b}, ${c}, ${d}, 0, 0)`;
}

export function splitWordSpans(
  element: HTMLElement,
  splits: Map<string, Segment[]>,
  isSlot: (kind: string) => boolean,
) {
  if (splits.size === 0) return;

  const children = Array.from(element.children) as HTMLElement[];
  const split = new Set<string>();

  for (const child of children) {
    if (child.hasAttribute(ATTR_EXITING)) continue;
    const id = child.getAttribute(ATTR_ID);
    if (!id || split.has(id)) continue;
    const charSegs = splits.get(id);
    if (!charSegs) continue;
    split.add(id);

    for (const seg of charSegs) {
      const span = createItem("span", seg.id);
      syncSlot(span, seg, isSlot);
      child.before(span);
    }
    child.remove();
  }
}

/**
 * Gives a slotted kind the nested box its own motion needs, and takes it away when
 * it stops being one — both directions have to work on a reused element. The kind
 * goes on the element because an exit outlives the segment that described it.
 */
function syncSlot(
  element: HTMLElement,
  segment: Segment,
  isSlot: (kind: string) => boolean,
) {
  if (segment.kind) element.setAttribute(ATTR_KIND, segment.kind);
  else element.removeAttribute(ATTR_KIND);

  // Plain text is the kind "text", which a plugin can mask too.
  if (!isSlot(segment.kind ?? "text")) {
    element.removeAttribute(ATTR_SLOT);
    // Also discards the inner span, if this element had one.
    if (element.firstElementChild || element.textContent !== segment.string)
      element.textContent = segment.string;
    return;
  }

  element.setAttribute(ATTR_SLOT, "");

  let inner = element.firstElementChild as HTMLElement | null;
  if (!inner) {
    element.textContent = "";
    inner = document.createElement("span");
    element.appendChild(inner);
  }
  if (inner.textContent !== segment.string) inner.textContent = segment.string;
}

/** The box the slide is applied to — the nested span for a slot, else the element. */
export function moverOf(element: HTMLElement): HTMLElement {
  return element.hasAttribute(ATTR_SLOT)
    ? ((element.firstElementChild as HTMLElement | null) ?? element)
    : element;
}

/** Keep survivors attached and retain their text nodes unless their content changes. */
export function reconcileChildren(
  element: HTMLElement,
  oldChildren: HTMLElement[],
  newIds: Set<string>,
  segments: Segment[],
  isSlot: (kind: string) => boolean,
) {
  const reusable = new Map<string, HTMLElement>();
  oldChildren.forEach((child) => {
    const id = child.getAttribute(ATTR_ID) as string;
    if (newIds.has(id) && !child.hasAttribute(ATTR_EXITING)) {
      reusable.set(id, child);
    }
  });

  // Remove stale text nodes left over from disabled-mode textContent updates
  Array.from(element.childNodes).forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      node.remove();
    }
  });

  let cursor = element.firstElementChild;
  const place = (child: HTMLElement) => {
    while (
      cursor?.hasAttribute(ATTR_SR) ||
      cursor?.hasAttribute(ATTR_EXITING)
    ) {
      cursor = cursor.nextElementSibling;
    }
    if (child === cursor) cursor = cursor.nextElementSibling;
    else element.insertBefore(child, cursor);
  };

  segments.forEach((segment) => {
    // Claimed once only: a shared ID would leave the earlier position empty.
    const existing = reusable.get(segment.id);
    if (existing) reusable.delete(segment.id);
    if (existing && (segment.string === "\n") !== (existing.tagName === "BR")) {
      if (existing === cursor) cursor = existing.nextElementSibling;
      existing.remove();
    }

    if (segment.string === "\n") {
      if (existing && existing.tagName === "BR") {
        place(existing);
      } else {
        place(createItem("br", segment.id));
      }
      return;
    }

    if (existing && existing.tagName !== "BR") {
      // A group replacement leaves a shared origin behind; the next morph would use it.
      existing.style.transformOrigin = "";
      syncSlot(existing, segment, isSlot);
      place(existing);
    } else {
      const span = createItem("span", segment.id);
      syncSlot(span, segment, isSlot);
      place(span);
    }
  });
}

let canvas: HTMLCanvasElement | undefined;
// Whether the font draws a pair as one glyph, per font string.
const pairs = new Map<string, Map<string, boolean>>();
const MAX_FONTS = 32; // A fluid font size is a new font string on every resize.
let watching = false;

/** The canvas font for a computed style. */
export function fontOf(style: CSSStyleDeclaration): string {
  return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}

export type Shaping = { font: string; ligatures: boolean; contextual: boolean };

/** What ligature detection needs from the root's style, or null where a canvas can't stand in for it. */
export function readShaping(style: CSSStyleDeclaration): Shaping | null {
  if (!parseFloat(style.fontSize)) return null;
  // A canvas can't apply feature settings, so it would shape glyphs the page isn't drawing.
  if (style.fontFeatureSettings && style.fontFeatureSettings !== "normal")
    return null;
  const ligatures = style.fontVariantLigatures || "normal";
  return {
    font: fontOf(style),
    ligatures:
      ligatures !== "none" &&
      !(
        ligatures.includes("no-common-ligatures") &&
        ligatures.includes("no-contextual")
      ),
    contextual: ligatures !== "none" && !ligatures.includes("no-contextual"),
  };
}

const FIRST = /^\P{M}\p{M}*/u;
const LAST = /\P{M}\p{M}*$/u;

const SPACING = 10;

function pairWidth(ruler: CanvasRenderingContext2D, a: string, b: string) {
  return (
    ruler.measureText(a + b).width -
    ruler.measureText(a).width -
    ruler.measureText(b).width
  );
}

/**
 * A ligature or contextual alternate narrows a pair, but so does kerning. Letter-spacing
 * tells them apart: it drops the substitution (Chromium) or one glyph's worth of spacing
 * with it (WebKit, Firefox), and leaves kerning be.
 */
function substitutes(ruler: CanvasRenderingContext2D, a: string, b: string) {
  const plain = pairWidth(ruler, a, b);
  // Unkerned pairs come back as float noise, not zero.
  if (Math.abs(plain) < 0.01 || !("letterSpacing" in ruler)) return false;
  ruler.letterSpacing = `${SPACING}px`;
  const spaced = pairWidth(ruler, a, b);
  // The canvas is shared with the ink ruler.
  ruler.letterSpacing = "0px";
  return Math.abs(spaced - plain) >= 0.01;
}

/** Whether a segment and the next are drawn as one glyph — false where the two can't touch. */
function pairRuler(font: string) {
  canvas ??= document.createElement("canvas");
  const ruler = canvas.getContext("2d");
  if (!ruler) return null;
  ruler.font = font;

  // A web font landing keeps the font string but changes every pair.
  if (!watching && typeof document !== "undefined" && document.fonts) {
    watching = true;
    document.fonts.addEventListener("loadingdone", () => pairs.clear());
  }
  let cache = pairs.get(font);
  if (!cache) {
    if (pairs.size >= MAX_FONTS) pairs.clear();
    pairs.set(font, (cache = new Map()));
  }
  const known = cache;

  return (a: Segment, b: Segment | undefined): boolean => {
    if (!b || a.string === "\n" || b.string === "\n") return false;
    const left = LAST.exec(a.string)?.[0]?.replace(" ", " ");
    const right = FIRST.exec(b.string)?.[0]?.replace(" ", " ");
    if (!left || !right) return false;
    const key = `${left}\n${right}`;
    let joined = known.get(key);
    if (joined === undefined) {
      joined = substitutes(ruler, left, right);
      known.set(key, joined);
    }
    return joined;
  };
}

const LIGATURE = "\u0000l"; // NUL never occurs in text, and `l` keeps it off a number's `\u0000n`.

const joined = (run: Segment[]): Segment => ({
  id: LIGATURE + run.map((s) => s.id).join("\u0000"),
  string: run.map((s) => s.string).join(""),
});

// Scripts shaped by their neighbours — joining, conjuncts, stacked marks — in swaps no width can see.
const SHAPED =
  /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Adlam}\p{Script=Mandaic}\p{Script=Hanifi_Rohingya}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Thai}\p{Script=Lao}\p{Script=Myanmar}\p{Script=Khmer}\p{Script=Tibetan}]/u;

const shaped = (segment: Segment, side: RegExp) =>
  segment.string !== "\n" && SHAPED.test(side.exec(segment.string)?.[0] ?? "");

// What contextual alternates swap: punctuation and symbols, like a colon raised between digits.
const SYMBOL = /^[\p{P}\p{S}]$/u;
let ink: CanvasRenderingContext2D | null | undefined;
const triples = new Map<string, Map<string, boolean>>();

/** The rows a glyph's ink spans, or null for an empty canvas. */
function inkRows(g: CanvasRenderingContext2D, w: number, h: number) {
  const data = g.getImageData(0, 0, w, h).data;
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3]! > 128) {
        if (top < 0) top = y;
        bottom = y;
      }
  return top < 0 ? null : `${top}-${bottom}`;
}

/**
 * Whether the font draws `mid` differently between `left` and `right`. A contextual
 * alternate can keep its width, so this compares ink: the three are drawn together,
 * the outer two erased by drawing them alone, and what's left set against `mid` alone.
 */
function swapsBetween(font: string, left: string, mid: string, right: string) {
  let known = triples.get(font);
  if (!known) {
    if (triples.size >= MAX_FONTS) triples.clear();
    triples.set(font, (known = new Map()));
  }
  const key = `${left}\n${mid}\n${right}`;
  const cached = known.get(key);
  if (cached !== undefined) return cached;
  if (ink === undefined)
    ink = document
      .createElement("canvas")
      .getContext("2d", { willReadFrequently: true });
  if (!ink) return false;
  const g = ink;
  g.font = font;
  const size = Math.ceil(g.measureText("M").width * 2) + 8;
  const w = Math.ceil(g.measureText(left + mid + right).width) + 16;
  g.canvas.width = Math.min(w, 2048);
  g.canvas.height = Math.min(size * 2, 512);
  g.font = font;
  const base = size + 4;
  const draw = (text: string, x: number, op: GlobalCompositeOperation) => {
    g.globalCompositeOperation = op;
    g.fillText(text, x, base);
  };
  const at = 8;
  const midAt = at + g.measureText(left + mid).width - g.measureText(mid).width;
  const rightAt =
    at + g.measureText(left + mid + right).width - g.measureText(right).width;
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  draw(left + mid + right, at, "source-over");
  draw(left, at, "destination-out");
  draw(right, rightAt, "destination-out");
  const together = inkRows(g, g.canvas.width, g.canvas.height);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  draw(mid, midAt, "source-over");
  const alone = inkRows(g, g.canvas.width, g.canvas.height);
  g.globalCompositeOperation = "source-over";
  const swaps = together !== alone;
  known.set(key, swaps);
  return swaps;
}

/**
 * Joins every run of segments the font draws as one glyph into a single segment,
 * since separate boxes can't form it. The ID is built from the parts', so the same
 * parts keep the same box from one morph to the next.
 */
export function ligate(
  segments: Segment[],
  shaping: Shaping | null,
): Segment[] {
  if (segments.length < 2) return segments;
  // Shaped scripts need no font to know about, so they share a box from the first render.
  const pair = shaping?.ligatures ? pairRuler(shaping.font) : null;
  // One test of the whole value, so text with nothing to join skips the pair-by-pair check.
  const text = segments.map((s) => s.string).join("");
  const joining = SHAPED.test(text);
  const contextual =
    !!shaping?.contextual && /[\p{P}\p{S}]/u.test(text) ? shaping.font : null;
  if (!pair && !joining && !contextual) return segments;

  const after = segments.map((a, i) => {
    const b = segments[i + 1];
    if (!b) return false;
    if (joining && shaped(a, LAST) && shaped(b, FIRST)) return true;
    // A digit slides inside its own slot, so only a glyph it changes earns it a shared box.
    if (a.kind || b.kind) return false;
    return pair ? pair(a, b) : false;
  });
  if (contextual) {
    for (let i = 1; i < segments.length - 1; i++) {
      const [l, m, r] = [segments[i - 1]!, segments[i]!, segments[i + 1]!];
      if (!SYMBOL.test(m.string) || l.string === "\n" || r.string === "\n")
        continue;
      const left = LAST.exec(l.string)?.[0];
      const right = FIRST.exec(r.string)?.[0];
      if (!left || !right) continue;
      if (swapsBetween(contextual, left, m.string, right))
        after[i - 1] = after[i] = true;
    }
  }

  const out: Segment[] = [];
  for (let i = 0; i < segments.length; i++) {
    const start = i;
    while (after[i]) i++;
    out.push(i === start ? segments[i]! : joined(segments.slice(start, i + 1)));
  }
  return out.length === segments.length ? segments : out;
}

// A space's ID comes from its offset, so it shifts whenever a line above changes length.
const isSpace = (s: Segment) => s.string === "\u00A0";

/** What a line draws, and the words that draw it — the same key on both sides is a line that didn't change. */
export function lineKey(line: Segment[]): string {
  return [
    line.map((s) => s.string).join(""),
    ...line.filter((s) => !isSpace(s)).map((s) => s.id),
  ].join("\u0000");
}

export type Runs = {
  before: [number, number][];
  after: [number, number][];
  keys: string[];
};

/**
 * Every stretch of segments that keeps its order and its text from one value to the
 * next, on both sides, within a line and starting and ending on a word. Spaces count
 * as kept wherever they stand between kept words, whatever their offset IDs became.
 */
export function stableRuns(before: Segment[], after: Segment[]): Runs {
  const at = new Map(before.map((s, i) => [s.id, i]));
  const runs: Runs = { before: [], after: [], keys: [] };
  const same = (x: Segment, y: Segment) =>
    x.string !== "\n" &&
    y.string !== "\n" &&
    ((isSpace(x) && isSpace(y)) || (x.id === y.id && x.string === y.string));
  for (let i = 0; i < after.length; ) {
    const o = at.get(after[i]!.id);
    if (o === undefined || isSpace(after[i]!) || !same(after[i]!, before[o]!)) {
      i++;
      continue;
    }
    let a = i;
    let b = o;
    while (
      a + 1 < after.length &&
      b + 1 < before.length &&
      same(after[a + 1]!, before[b + 1]!)
    ) {
      a++;
      b++;
    }
    while (a > i && isSpace(after[a]!)) {
      a--;
      b--;
    }
    if (a > i) {
      runs.after.push([i, a]);
      runs.before.push([o, b]);
      runs.keys.push(lineKey(after.slice(i, a + 1)));
    }
    i = a + 1;
  }
  return runs;
}

/**
 * Mid-morph, the runs already drawn whole that the new value still holds intact —
 * where each one now sits. Recomputing runs instead could extend one and swap its box.
 */
export function intactRuns(
  whole: Segment[][],
  after: Segment[],
): [number, number][] {
  const at = new Map(after.map((s, i) => [s.id, i]));
  const ranges: [number, number][] = [];
  for (const run of whole) {
    const start = at.get(run[0]!.id);
    if (start === undefined) continue;
    const intact = run.every((part, k) => {
      const now = after[start + k];
      return (
        !!now &&
        now.string === part.string &&
        (isSpace(part) || now.id === part.id)
      );
    });
    if (intact) ranges.push([start, start + run.length - 1]);
  }
  return ranges.sort((a, b) => a[0] - b[0]);
}

/**
 * Joins each run a morph leaves alone into one segment, so it is drawn as one run of
 * text and moves as one box: a morph splits only what it touches. Same IDs as a
 * ligature — built from the parts', spaces aside — so a run keeps its box across morphs.
 */
export function joinRuns(
  segments: Segment[],
  ranges: [number, number][],
): { segments: Segment[]; parts: Map<string, Segment[]> } {
  const parts = new Map<string, Segment[]>();
  if (ranges.length === 0) return { segments, parts };
  const starts = new Map(ranges);
  const out: Segment[] = [];
  for (let i = 0; i < segments.length; i++) {
    const end = starts.get(i);
    if (end === undefined) {
      out.push(segments[i]!);
      continue;
    }
    const run = segments.slice(i, end + 1);
    const whole = {
      ...joined(run.filter((s) => !isSpace(s))),
      string: run.map((s) => s.string).join(""),
    };
    parts.set(whole.id, run);
    out.push(whole);
    i = end;
  }
  return { segments: out, parts };
}

// The mask every slot draws: how far its glyphs reach, so the stylesheet can grow the clip to fit.

/** What a slot holds unless its kind says otherwise: digits, separators, common affixes. */
export const DIGIT_INK = "0123456789$€£¥%,.";
let inkCanvas: HTMLCanvasElement | undefined;

type Ink = { ascent: number; descent: number; top: number; bottom: number };
const inks = new Map<string, Ink>();
let watchingFonts = false;

/** The font's content area and the ink of `glyphs`, measured once per font. */
function measureInk(font: string, glyphs: string): Ink | null {
  const key = `${font}\u0000${glyphs}`;
  const cached = inks.get(key);
  if (cached) return cached;
  inkCanvas ??= document.createElement("canvas");
  const ruler = inkCanvas.getContext("2d");
  if (!ruler) return null;
  ruler.font = font;
  const m = ruler.measureText(glyphs);
  if (!m.fontBoundingBoxAscent && !m.fontBoundingBoxDescent) return null;
  const ink = {
    ascent: m.fontBoundingBoxAscent,
    descent: m.fontBoundingBoxDescent,
    top: m.actualBoundingBoxAscent,
    bottom: m.actualBoundingBoxDescent,
  };
  inks.set(key, ink);
  // A web font landing keeps the font string but changes every metric.
  if (!watchingFonts && document.fonts) {
    watchingFonts = true;
    document.fonts.addEventListener("loadingdone", () => inks.clear());
  }
  return ink;
}

function lengthOf(value: string, fontSize: number, fallback: number): number {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return fallback;
  return value.trim().endsWith("em") ? n * fontSize : n;
}

export type SlotClip = {
  /** The ink's reach from the line's centre, in em — what the stylesheet reads. */
  inkTop: number | null;
  inkBottom: number | null;
  /** How far the stylesheet will grow the clip past the line, in px. */
  top: number;
  bottom: number;
};

export const NO_CLIP: SlotClip = {
  inkTop: null,
  inkBottom: null,
  top: 0,
  bottom: 0,
};

// Asked once a measurement exists to apply them to; neither answer changes.
let supportsLh: boolean | undefined;
let supportsRound: boolean | undefined;

/**
 * The slot clip the stylesheet will draw for this font and line-height, so the
 * slide can clear it. Mirrors the slot rule in styles.ts; with no measurement it
 * falls back to no overflow, the one case the stylesheet can't be followed.
 */
export function slotClip(style: CSSStyleDeclaration, glyphs: string): SlotClip {
  const ink = measureInk(fontOf(style), glyphs);
  const fontSize = parseFloat(style.fontSize);
  if (!ink || !fontSize) return NO_CLIP;
  supportsLh ??= CSS.supports("height: 1lh");
  if (!supportsLh) return NO_CLIP;

  const fade = lengthOf(
    style.getPropertyValue("--morph-fade"),
    fontSize,
    0.15 * fontSize,
  );
  const lineHeight =
    style.lineHeight === "normal"
      ? ink.ascent + ink.descent
      : parseFloat(style.lineHeight);
  // The content area is centred in the line box, so its centre sits (ascent - descent) / 2 above the baseline.
  const centre = (ink.ascent - ink.descent) / 2;
  const inkTop = ink.top - centre;
  const inkBottom = ink.bottom + centre;
  supportsRound ??= CSS.supports("width: round(up, 1.5px, 1px)");
  const round = supportsRound ? Math.ceil : (n: number) => n;
  const past = (reach: number) =>
    round(Math.max(0, fade + reach - lineHeight / 2));
  return {
    inkTop: inkTop / fontSize,
    inkBottom: inkBottom / fontSize,
    top: past(inkTop),
    bottom: past(inkBottom),
  };
}

export function animateExit(
  child: HTMLElement,
  options: {
    dx: number;
    dy: number;
    duration: number;
    ease: string;
  },
) {
  const { dx, dy, duration, ease } = options;

  const slide = child.animate(
    {
      transform: `translate(${dx}px, ${dy}px)`,
      offset: 1,
    },
    {
      duration,
      easing: ease,
      fill: "both",
    },
  );

  const fadeAnimation = child.animate(
    {
      opacity: 0,
      offset: 1,
    },
    {
      duration: fadeDuration(duration, 0.25),
      easing: "linear",
      fill: "both",
    },
  );

  fadeAnimation.onfinish = () => child.remove();
  return [slide, fadeAnimation];
}

export function animateEnterOrPersist(
  child: HTMLElement,
  options: {
    deltaX: number;
    deltaY: number;
    isNew: boolean;
    previous?: AnimationState;
    duration: number;
    ease: string;
  },
) {
  const { deltaX, deltaY, isNew, duration, ease } = options;

  const prev = cancelAnimations(child, options.previous);

  const startX = deltaX + prev.tx;
  const startY = deltaY + prev.ty;
  const startOpacity = isNew && prev.opacity >= 1 ? 0 : prev.opacity;

  if (!isNew && startX === 0 && startY === 0 && startOpacity === 1) return [];

  const motion = [
    child.animate(
      [
        {
          transform: `translate(${startX}px, ${startY}px)`,
        },
        { transform: "none" },
      ],
      {
        duration,
        easing: ease,
        fill: ARRIVE,
      },
    ),
  ];

  if (startOpacity < 1) {
    motion.push(
      child.animate([{ opacity: startOpacity }, { opacity: 1 }], {
        duration: fadeDuration(duration, isNew ? 0.5 : 0.25),
        delay: isNew ? fadeDuration(duration, 0.25) : 0,
        easing: "linear",
        fill: ARRIVE,
      }),
    );
  }
  return motion;
}

// Where characters moving becomes one thing swapped for another. Past this, nothing
// that survived is near enough to animate from, and the run smears.
export const GROUP_MIN = 6;

// Deeper than a character's 0.95, so the run reads as receding, not as a glyph settling.
const GROUP_SCALE = 0.8;

const GROUP_EXIT_FADE = 0.45;
const GROUP_ENTER_FADE = 0.35;

/** A run's centre, restated per member — `transform-origin` is relative to each box. */
function originsFor(rects: DOMRect[]): string[] {
  const left = Math.min(...rects.map((r) => r.left));
  const right = Math.max(...rects.map((r) => r.right));
  const top = Math.min(...rects.map((r) => r.top));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  const centreX = (left + right) / 2;
  const centreY = (top + bottom) / 2;

  return rects.map((r) => `${centreX - r.left}px ${centreY - r.top}px`);
}

/** Collapses a wholly-replaced run towards its own centre and fades it out. */
export function animateGroupExit(
  elements: HTMLElement[],
  { rects, duration, ease }: RunContext<unknown>,
) {
  const origins = originsFor(rects);

  elements.forEach((element, i) => {
    cancelAll(element);
    element.style.transformOrigin = origins[i]!;

    element.animate(
      { transform: `scale(${GROUP_SCALE})`, offset: 1 },
      { duration, easing: ease, fill: "both" },
    );

    const fade = element.animate(
      { opacity: 0, offset: 1 },
      { duration: duration * GROUP_EXIT_FADE, easing: "linear", fill: "both" },
    );
    fade.onfinish = () => element.remove();
  });
}

/** The same gesture in reverse, for the run arriving in its place. */
export function animateGroupEnter(
  elements: HTMLElement[],
  { rects, from, duration, ease }: RunContext<unknown>,
) {
  const origins = originsFor(rects);

  elements.forEach((element, i) => {
    const prev = cancelAnimations(element, from[i]);
    element.style.transformOrigin = origins[i]!;

    element.animate(
      { transform: `scale(${GROUP_SCALE})`, offset: 0 },
      { duration, easing: ease, fill: ARRIVE },
    );

    const startOpacity = prev.opacity >= 1 ? 0 : prev.opacity;
    element.animate([{ opacity: startOpacity }, { opacity: 1 }], {
      duration: duration * GROUP_ENTER_FADE,
      easing: "linear",
      fill: ARRIVE,
    });
  });
}

/**
 * Maximal stretches of `members` adjacent in `all`. A run broken by a survivor is no
 * replacement — that survivor is right there to move relative to.
 */
export function replacedRuns(
  all: HTMLElement[],
  members: Set<HTMLElement>,
): HTMLElement[][] {
  const runs: HTMLElement[][] = [];
  let run: HTMLElement[] = [];

  const flush = () => {
    if (run.length > 0) runs.push(run);
    run = [];
  };

  for (const element of all) {
    if (members.has(element)) run.push(element);
    else flush();
  }
  flush();

  return runs;
}

// Shares of the morph, not fixed lengths. The outgoing share is larger because a
// digit that has already left is a hole in the number.
const NUMBER_EXIT_FADE = 0.45;
const NUMBER_ENTER_FADE = 0.25;

// A digit has to clear the whole mask, which can outgrow a tight line.
const slide = ({ line }: MotionContext<unknown>) => line.clear;

/**
 * The slot takes the FLIP correction, the character inside it takes the slide and
 * fade. Keeping the slide off the slot is what lets a digit cross a whole line box
 * without the next morph measuring it as moved.
 */
export function animateNumberExit(
  slot: HTMLElement,
  ctx: MotionContext<unknown>,
) {
  const { delta, mover, duration, ease } = ctx;

  slot.animate(
    { transform: `translate(${delta.x}px, ${delta.y}px)`, offset: 1 },
    { duration, easing: ease, fill: "both" },
  );

  mover.animate(
    { transform: `translate(0px, ${slide(ctx)}px)`, offset: 1 },
    { duration, easing: ease, fill: "both" },
  );

  const fadeAnimation = mover.animate(
    { opacity: 0, offset: 1 },
    { duration: duration * NUMBER_EXIT_FADE, easing: "linear", fill: "both" },
  );

  // The slot goes, not just its contents.
  fadeAnimation.onfinish = () => slot.remove();
}

export function animateNumberEnter(
  slot: HTMLElement,
  ctx: MotionContext<unknown>,
) {
  const { mover, kind, duration, ease } = ctx;

  animateNumberPersist(slot, ctx);

  const prev = cancelAnimations(mover, ctx.moverFrom);

  // Digits arrive from above, separators from below, so each reads as its own event.
  const from = kind === "digit" ? -slide(ctx) : slide(ctx);

  mover.animate(
    { transform: `translate(0px, ${prev.ty + from}px)`, offset: 0 },
    { duration, easing: ease, fill: ARRIVE },
  );

  const startOpacity = prev.opacity >= 1 ? 0 : prev.opacity;
  if (startOpacity < 1) {
    mover.animate([{ opacity: startOpacity }, { opacity: 1 }], {
      duration: duration * NUMBER_ENTER_FADE,
      easing: "linear",
      fill: ARRIVE,
    });
  }
}

export function animateNumberPersist(
  slot: HTMLElement,
  ctx: MotionContext<unknown>,
) {
  const { delta, duration, ease } = ctx;

  const { tx, ty } = ctx.from ?? readAnimationState(slot);
  cancelAll(slot);

  const startX = delta.x + tx;
  const startY = delta.y + ty;

  if (startX === 0 && startY === 0) return;

  slot.animate(
    { transform: `translate(${startX}px, ${startY}px)`, offset: 0 },
    { duration, easing: ease, fill: ARRIVE },
  );
}
