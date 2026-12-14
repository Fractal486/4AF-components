import { prefersReducedMotion } from "@/registry/lib/reduced-motion";

// A rail heading and its scrolling ticks inherit both the lens and delay from their group.
export function rulerStyle(row: HTMLElement) {
  return row.hasAttribute("data-rail-heading") && row.parentElement ? row.parentElement.style : row.style;
}

// The rail's entrance lasts as long as a stagger that starts with an 18ms gap and shortens each
// gap by 3%, but its gaps are even, so it keeps one pace instead of speeding up toward the end.
const RAIL_GAP = 18;
const RAIL_RATIO = 0.97;
const railSpan = (turns: number) => RAIL_GAP * (1 - RAIL_RATIO ** turns) / (1 - RAIL_RATIO);
const railDelay = (turn: number, last: number) => last ? turn * railSpan(last) / last : 0;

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
  // Rail delays depend on how many turns there are, so they hold turns until the count is in.
  const delays: [CSSStyleDeclaration, number, number?][] = [];
  let turn = 0;

  for (const part of parts) {
    let delay = 0;
    let railTurn: number | undefined;
    if (!still) {
      // The rail's search button sits above the scrollport. Phone rows use the full screen.
      const clip = nav?.contains(part) ? bounds : undefined;
      const { top, bottom } = part.getBoundingClientRect();
      const visible = bottom > (clip?.top ?? 0) && top < Math.min(clip?.bottom ?? height, height);
      // Offscreen rail rows share the next turn. Offscreen phone rows appear immediately.
      if (rail) railTurn = turn;
      else if (visible) delay = menuDelay(turn);
      if (visible) turn++;
    }
    delays.push([rulerStyle(part), delay, railTurn]);
    if (dot && part.hasAttribute("data-menu-active")) delays.push([dot.style, delay]);
  }

  const last = Math.max(0, ...delays.map(([, , railTurn]) => railTurn ?? 0));
  for (const [style, delay, railTurn] of delays) {
    const ms = railTurn === undefined ? delay : railDelay(railTurn, last);
    style.setProperty("--reveal-delay", `${Math.round(ms * 10) / 10}ms`);
  }
}
