"use client";

import { useEffect, useRef } from "react";

/** How far a finger must travel sideways before the swipe counts. */
const SWIPE_DISTANCE = 56;

/** Travel before the gesture commits to an axis; a vertical start is a scroll and is left alone. */
const AXIS_LOCK = 10;

/**
 * Whether something under the finger already owns sideways gestures: a field, a horizontal
 * scroller (a code block, a wide table), or an element that claims the axis with `touch-action`,
 * such as a slider.
 */
function ownsHorizontalGestures(target: EventTarget | null) {
  let element = target instanceof Element ? target : null;
  while (element && element !== document.body) {
    if (element.matches("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return true;
    const style = getComputedStyle(element);
    if (style.touchAction === "none" || style.touchAction.includes("pan-y")) return true;
    if (/(auto|scroll)/.test(style.overflowX) && element.scrollWidth > element.clientWidth) return true;
    element = element.parentElement;
  }
  return false;
}

/**
 * Calls `onSwipe` when one finger swipes across the page in `direction`; null turns it off.
 * The listeners are passive and never cancel the touch, so scrolling and taps are unaffected,
 * and only touch counts: a mouse drag still selects text.
 */
export function useSwipe(direction: "left" | "right" | null, onSwipe: () => void) {
  const onSwipeRef = useRef(onSwipe);
  useEffect(() => {
    onSwipeRef.current = onSwipe;
  });

  useEffect(() => {
    if (!direction) return;
    const sign = direction === "right" ? 1 : -1;
    let start: { x: number; y: number } | null = null;
    let horizontal = false;

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      start = event.touches.length === 1 && touch && !ownsHorizontalGestures(event.target)
        ? { x: touch.clientX, y: touch.clientY }
        : null;
      horizontal = false;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      // A second finger, or a child that handled the move itself, ends the gesture.
      if (!start || !touch || event.touches.length > 1 || event.defaultPrevented) {
        start = null;
        return;
      }
      const dx = (touch.clientX - start.x) * sign;
      const dy = Math.abs(touch.clientY - start.y);
      if (!horizontal) {
        if (dy >= AXIS_LOCK && dy >= Math.abs(dx)) start = null;
        else if (Math.abs(dx) >= AXIS_LOCK) horizontal = true;
        return;
      }
      // Back the other way, or drifting into a diagonal: not this swipe. A finger wobbles, so
      // a little vertical travel is allowed even while the sideways travel is still short.
      if (dx < -AXIS_LOCK || dy > Math.max(2 * AXIS_LOCK, Math.abs(dx))) {
        start = null;
        return;
      }
      if (dx >= SWIPE_DISTANCE) {
        start = null;
        onSwipeRef.current();
      }
    };
    const onEnd = () => {
      start = null;
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [direction]);
}
