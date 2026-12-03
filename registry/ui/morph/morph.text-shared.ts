/** Shared attributes, option defaults, LCS, and the reduced-motion listener. */
import type { SpringParams } from "./morph.text-animate";

export const ATTR_ROOT = "data-morph-root";
export const ATTR_ITEM = "data-morph-item";
export const ATTR_ID = "data-morph-id";
export const ATTR_KIND = "data-morph-kind";
export const ATTR_SLOT = "data-morph-slot";
export const ATTR_EXITING = "data-morph-exiting";
export const ATTR_LINGER = "data-morph-lingering"; // Leaving, but still holding its place in the line.
export const ATTR_MOVING = "data-morph-moving"; // On a box while its own motion runs: only then is a slot masked.
export const ATTR_SR = "data-morph-sr"; // Not a segment — every walk of root.children skips it.
export const ATTR_TEXT = "data-morph-text"; // The value as plain text while nothing is moving.
export const ATTR_DEBUG = "data-morph-debug";
export const ATTR_WILL_CHANGE = "data-morph-will-change";
export const EMPTY_ID = "empty";
export const VAR_INK_TOP = "--morph-ink-top"; // The digits' ink reach from the line's centre, in em; set per font by the engine.
export const VAR_INK_BOTTOM = "--morph-ink-bottom";
export const DEBUG_GUARD = Symbol.for("4af.morph.debug"); // A global, not an import, so the debug checks cost nothing when unused.
export const DEBUG_CHECK = Symbol.for("4af.morph.check");

export type Segment = {
  id: string;
  string: string;
  /** The plugin-defined kind that picks the segment's hooks; absent for ordinary text. */
  kind?: string;
};

export interface BaseMorphOptions {
  element: HTMLElement;
  /** Ignored when `ease` is a spring, which settles on its own physics. */
  duration?: number;
  ease?: string | SpringParams;
  locale?: Intl.LocalesArgument;
  disabled?: boolean;
  respectReducedMotion?: boolean;
  onAnimationStart?: () => void;
  onAnimationComplete?: () => void;
}

export const BASE_DEFAULTS = {
  locale: "en",
  duration: 400,
  ease: "cubic-bezier(0.19, 1, 0.22, 1)",
  disabled: false,
  respectReducedMotion: true,
} as const;

/**
 * Longest common subsequence as paired indices. Walked forwards so ties go to the
 * earliest match — backwards, a repeated word flies across the block.
 */
export function lcsIndices(a: string[], b: string[]): [number[], number[]] {
  const m = a.length;
  const n = b.length;
  const ai: number[] = [];
  const bi: number[] = [];
  let prefix = 0;
  while (prefix < m && prefix < n && a[prefix] === b[prefix]) {
    ai.push(prefix);
    bi.push(prefix++);
  }
  if (prefix === m || prefix === n) return [ai, bi];

  const columns = n - prefix + 1;
  const dp = new Uint32Array((m - prefix + 1) * columns);

  for (let i = m - 1; i >= prefix; i--) {
    const row = (i - prefix) * columns;
    const next = row + columns;
    for (let j = n - 1; j >= prefix; j--) {
      const column = j - prefix;
      dp[row + column] =
        a[i] === b[j]
          ? dp[next + column + 1]! + 1
          : Math.max(dp[next + column]!, dp[row + column + 1]!);
    }
  }

  let i = prefix;
  let j = prefix;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      ai.push(i);
      bi.push(j);
      i++;
      j++;
    } else if (
      dp[(i - prefix + 1) * columns + j - prefix]! >=
      dp[(i - prefix) * columns + j - prefix + 1]!
    ) {
      i++;
    } else {
      j++;
    }
  }

  return [ai, bi];
}

export type ReducedMotionState = {
  readonly prefersReducedMotion: boolean;
  destroy: () => void;
};

export function createReducedMotionListener(): ReducedMotionState {
  if (typeof window === "undefined") {
    return { prefersReducedMotion: false, destroy: () => {} };
  }

  const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const state = { prefersReducedMotion: mediaQuery.matches, destroy };

  function onChange(event: MediaQueryListEvent) {
    state.prefersReducedMotion = event.matches;
  }

  function destroy() {
    mediaQuery.removeEventListener("change", onChange);
  }

  mediaQuery.addEventListener("change", onChange);
  return state;
}
