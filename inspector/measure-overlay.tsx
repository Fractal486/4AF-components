"use client";

import { useEffect, type RefObject } from "react";
import { BACKDROP, MODAL_BACKDROP, contains, hasPaint, intersection, type Point, type Rect } from "./measure-geometry";
import type { createMeasureRenderer, Drag } from "./measure-renderer";

/**
 * Drag across a demo's empty canvas to x-ray what the selection covers: boxes become
 * blueprint blocks labelled with their size, padding and gaps are hatched and measured,
 * content boxes are dashed, and text turns into skeleton bars. The demo and any popup it has
 * open are measured afresh every frame, so an entrance animation reads out as it settles.
 * Letting go fades the layer away. On touch, where a drag scrolls the page, the measurement
 * starts from a press held still for a moment, and then follows the finger.
 *
 * Everything is painted onto one fixed canvas clipped to the selection, so the page itself is
 * never restyled. Open popups stay open: Base UI dismisses them on a mouse click, not a press,
 * and the click that ends a drag is swallowed.
 */
export function MeasureOverlay({
  canvasRef,
  contentRef,
}: {
  /** The demo canvas; a drag starts on its empty area. */
  canvasRef: RefObject<HTMLElement | null>;
  /** The element holding the demo, which a press inside of belongs to the demo instead. */
  contentRef: RefObject<HTMLElement | null>;
}) {
  useEffect(() => {
    const canvasEl = canvasRef.current;
    const content = contentRef.current;
    if (!canvasEl || !content) return;

    let renderer: ReturnType<typeof createMeasureRenderer> | undefined;
    let press: AbortController | null = null;

    const onPointerDown = (event: PointerEvent) => {
      if (replaying || press || event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const bounds = pressBounds(target, event, canvasEl, content);
      if (!bounds) return;

      // Track the first gesture synchronously, even while the renderer is in flight.
      // A late import must never resurrect a released press or an unmounted demo.
      const controller = new AbortController();
      press = controller;
      const { signal } = controller;
      const options = { capture: true, signal };
      const { pointerId, clientX: x0, clientY: y0 } = event;
      const touch = event.pointerType === "touch";
      const drag: Drag = { x0, y0, x: x0, y: y0, bounds };
      let active = false;
      let timer: number | undefined;

      if (!renderer) {
        void import("./measure-renderer").then(({ createMeasureRenderer }) => {
          if (signal.aborted) return;
          renderer = createMeasureRenderer(canvasEl, content);
          if (active) renderer.show(drag);
        }, () => controller.abort());
      }

      signal.addEventListener("abort", () => {
        window.clearTimeout(timer);
        if (active) renderer?.hide();
        press = null;
      });

      if (touch) {
        // A tap or swipe never installs a blocking listener. Only a stationary hold
        // turns the finger into a selection and takes over scrolling until release.
        timer = window.setTimeout(() => {
          active = true;
          window.addEventListener("touchmove", preventScroll, { ...options, passive: false });
          navigator.vibrate?.(8);
          renderer?.show(drag);
        }, TOUCH_HOLD_MS);
      } else {
        // Select and Menu dismiss on the press itself. Replay it on release if the
        // pointer didn't drag, preserving focus and text selection in the meantime.
        event.preventDefault();
        event.stopPropagation();
      }

      const onPointerMove = (move: PointerEvent) => {
        if (move.pointerId !== pointerId) return;
        if (touch && !active) {
          if (Math.hypot(move.clientX - x0, move.clientY - y0) >= TOUCH_SLOP) controller.abort();
          return;
        }
        follow(drag, move);
        if (active || Math.hypot(drag.x - x0, drag.y - y0) < DRAG_THRESHOLD) return;
        active = true;
        // Capturing earlier would retarget clicks away from a modal's backdrop.
        try {
          canvasEl.setPointerCapture?.(pointerId);
        } catch {
          // Synthetic pointers can't be captured; window listeners still track them.
        }
        renderer?.show(drag);
      };

      const onPointerUp = (up: PointerEvent) => {
        if (up.pointerId !== pointerId) return;
        if (active) {
          follow(drag, up);
          renderer?.draw();
          swallowNextClick();
        } else if (!touch) {
          replayPress(target, up, canvasEl);
        }
        controller.abort();
      };

      const onHeldPress = (held: Event) => {
        if (replaying || (touch && !active)) return;
        held.preventDefault();
        held.stopPropagation();
      };

      window.addEventListener("pointermove", onPointerMove, options);
      window.addEventListener("pointerup", onPointerUp, options);
      window.addEventListener("pointercancel", (cancel) => {
        if (cancel.pointerId === pointerId) controller.abort();
      }, options);
      window.addEventListener("blur", () => controller.abort(), { signal });
      window.addEventListener("keydown", (key) => {
        if (key.key !== "Escape") return;
        if (active) {
          // Escape ends the measurement, leaving the measured popup open.
          key.preventDefault();
          key.stopPropagation();
          swallowNextClick();
        }
        controller.abort();
      }, options);
      window.addEventListener("mousedown", onHeldPress, options);
      window.addEventListener("selectstart", onHeldPress, options);
      window.addEventListener("contextmenu", (menu) => {
        if (touch || active) menu.preventDefault();
      }, options);
    };

    // Modal backdrops live outside the canvas, so the entry point listens on window.
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      press?.abort();
      renderer?.destroy();
    };
  }, [canvasRef, contentRef]);

  return null;
}

/* -- Pointer ------------------------------------------------------------------------- */

const DRAG_THRESHOLD = 4;
/** How long a touch press must stay still to start measuring, and how far it may drift. */
const TOUCH_HOLD_MS = 350;
const TOUCH_SLOP = 8;

function preventScroll(event: TouchEvent) {
  if (event.cancelable) event.preventDefault();
}

function follow(drag: Drag, event: PointerEvent) {
  const { bounds } = drag;
  drag.x = Math.min(Math.max(event.clientX, bounds.x), bounds.x + bounds.w);
  drag.y = Math.min(Math.max(event.clientY, bounds.y), bounds.y + bounds.h);
}

/** The canvas as far as it's in view: cut by every scrolling or clipping ancestor. */
function visibleBounds(canvasEl: HTMLElement): Rect {
  const box = canvasEl.getBoundingClientRect();
  let bounds: Rect = { x: box.left, y: box.top, w: box.width, h: box.height };
  for (let el = canvasEl.parentElement; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    // The root element scrolls the window, so its box is the viewport rather than the page.
    const rect = el === document.documentElement ? new DOMRect() : el.getBoundingClientRect();
    const viewport = { x: rect.left + el.clientLeft, y: rect.top + el.clientTop, w: el.clientWidth, h: el.clientHeight };
    bounds = intersection(bounds, viewport) ?? { x: bounds.x, y: bounds.y, w: 0, h: 0 };
  }
  return bounds;
}

/** Set while a held-back press is replayed, so the replay passes straight through. */
let replaying = false;

/**
 * Where a press may draw a selection, or null when it belongs to something else. A press on the
 * canvas's empty area selects within the playground. With a dialog or sheet open its backdrop
 * covers the page, so a press anywhere on it selects across the window, where a sheet sits.
 */
function pressBounds(target: Element, event: PointerEvent, canvasEl: HTMLElement, content: HTMLElement): Rect | null {
  if (canvasEl.contains(target)) return isEmptySpace(target, content) ? visibleBounds(canvasEl) : null;
  if (!target.closest(BACKDROP)) return null;
  if (document.querySelector(MODAL_BACKDROP)) {
    return { x: 0, y: 0, w: document.documentElement.clientWidth, h: document.documentElement.clientHeight };
  }
  // A Select's backdrop: only where the canvas's empty space lies beneath it.
  const bounds = visibleBounds(canvasEl);
  const point: Point = [event.clientX, event.clientY];
  if (!contains(bounds, point)) return null;
  const under = document.elementsFromPoint?.(point[0], point[1]).find((el) => !el.closest(BACKDROP));
  if (under) return canvasEl.contains(under) && isEmptySpace(under, content) ? bounds : null;
  const demo = content.getBoundingClientRect();
  return contains({ x: demo.left, y: demo.top, w: demo.width, h: demo.height }, point) ? null : bounds;
}

const INTERACTIVE = "a[href], button, input, select, textarea, label, summary, [role], [tabindex], [contenteditable]";

/**
 * Marks a demo element whose paint is a backdrop rather than content, such as a full-bleed
 * background that covers the whole canvas. A press on it still starts a selection; text and
 * interactive elements on top of it still belong to the demo.
 */
const MEASURE_BACKDROP = "data-measure-backdrop";

/**
 * Whether a press lands on nothing visible: the canvas itself, or a demo's layout wrapper
 * around its component, such as the space around the app-shell demos' fitted window. Anything
 * painted, holding text, or interactive between the press and the canvas belongs to the demo,
 * except paint on an element marked as a backdrop.
 */
function isEmptySpace(target: Element, content: HTMLElement) {
  if (!content.contains(target)) return true;
  for (let el: Element | null = target; el && el !== content.parentElement; el = el.parentElement) {
    if (el.matches(INTERACTIVE)) return false;
    if (!el.hasAttribute(MEASURE_BACKDROP) && hasPaint(getComputedStyle(el))) return false;
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return false;
    }
  }
  return true;
}

/**
 * Re-sends a held-back press that ended without a drag, just before its release, so the click
 * dismisses popups exactly as it would have: on the press, or on the click that follows.
 */
function replayPress(target: Element, at: PointerEvent, canvasEl: HTMLElement) {
  const init = { bubbles: true, cancelable: true, composed: true, clientX: at.clientX, clientY: at.clientY, button: 0, buttons: 1 };
  const Pointer = typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
  replaying = true;
  try {
    target.dispatchEvent(new Pointer("pointerdown", { ...init, pointerId: at.pointerId, pointerType: at.pointerType || "mouse", isPrimary: true }));
    const down = new MouseEvent("mousedown", init);
    target.dispatchEvent(down);
    // A synthetic press has no default action, so do the focus change a real one would:
    // focus what was pressed, or end a text edit when nothing focusable was hit.
    if (!down.defaultPrevented) pressFocus(target, canvasEl);
  } finally {
    replaying = false;
  }
}

const FOCUSABLE =
  'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], summary, [tabindex], [contenteditable=""], [contenteditable="true"]';

function pressFocus(target: Element, canvasEl: HTMLElement) {
  const focusable = target.closest<HTMLElement>(FOCUSABLE);
  if (focusable) {
    if (document.activeElement !== focusable) focusable.focus({ preventScroll: true });
    return;
  }
  // Only a text field in the canvas itself is blurred: a popup's focus sits behind its own
  // focus trap, which a blur would trip, so it would then ignore the click dismissing it.
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    canvasEl.contains(active) &&
    active.matches('input, textarea, [contenteditable=""], [contenteditable="true"]')
  ) {
    active.blur();
  }
}

/** The click that ends a drag would otherwise dismiss the popup being measured. */
function swallowNextClick() {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
}
