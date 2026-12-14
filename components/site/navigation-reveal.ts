import { prefersReducedMotion } from "@/registry/lib/reduced-motion";

// A rail heading and its scrolling ticks inherit both the lens and delay from their group.
export function rulerStyle(row: HTMLElement) {
  return row.hasAttribute("data-rail-heading") && row.parentElement ? row.parentElement.style : row.style;
}

// The rail starts with an 18ms gap and shortens each subsequent gap by 3%.
const RAIL_GAP = 18;
const RAIL_RATIO = 0.97;
const railDelay = (turn: number) => RAIL_GAP * (1 - RAIL_RATIO ** turn) / (1 - RAIL_RATIO);

// The phone menu waits 60ms, then adds 12ms per visible row up to the 18th step.
const menuDelay = (turn: number) => 60 + Math.min(turn, 18) * 12;

/** Measure the whole entrance before changing any styles. Only visible rows take a turn. */
export function staggerNavigation(root: HTMLElement | null) {
  if (!root) return;
  const rail = root.hasAttribute("data-rail-overlay");
  const parts = root.querySelectorAll<HTMLElement>(rail
    ? "[data-rail-enter], [data-rail-row], [data-rail-end]"
    : "[data-reveal]:not([data-menu-dot])");
  const still = prefersReducedMotion();
  const height = still ? 0 : window.innerHeight;
  const nav = rail && !still ? root.querySelector("nav") : null;
  const bounds = nav?.getBoundingClientRect();
  const dot = rail ? null : root.querySelector<HTMLElement>("[data-menu-dot]");
  const delays: [CSSStyleDeclaration, number][] = [];
  let turn = 0;

  for (const part of parts) {
    let delay = 0;
    if (!still) {
      // The rail's search button sits above the scrollport. Phone rows use the full screen.
      const clip = nav?.contains(part) ? bounds : undefined;
      const { top, bottom } = part.getBoundingClientRect();
      const visible = bottom > (clip?.top ?? 0) && top < Math.min(clip?.bottom ?? height, height);
      // Offscreen rail rows share the next turn. Offscreen phone rows appear immediately.
      if (rail) delay = railDelay(turn);
      else if (visible) delay = menuDelay(turn);
      if (visible) turn++;
    }
    delays.push([rulerStyle(part), delay]);
    if (dot && part.hasAttribute("data-menu-active")) delays.push([dot.style, delay]);
  }

  for (const [style, delay] of delays) {
    style.setProperty("--reveal-delay", `${Math.round(delay * 10) / 10}ms`);
  }
}
