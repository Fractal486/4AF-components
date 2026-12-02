"use client";

import { useCallback, useRef, useState, type RefObject, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

export interface LightboxZoom {
  /** 1 at the fitted size. */
  scale: number;
  /** Offset of the photo's centre from the viewport's, in CSS pixels. */
  x: number;
  y: number;
}

const REST: LightboxZoom = { scale: 1, x: 0, y: 0 };
/** Zoom to at least twice the fitted size, further for a large photo, never past 4x. */
const MIN_ZOOM = 2;
const MAX_ZOOM = 4;
/** Movement that turns a press into a drag, so a slightly shaky click still zooms. */
const DRAG_THRESHOLD = 3;
/** A mostly horizontal touch drag this long, on an unzoomed photo, moves to the next one. */
const SWIPE_DISTANCE = 48;
/** Arrow keys pan by this share of the viewport, bringing that side of the photo into view. */
const KEY_STEP = 0.1;
const PAN_KEYS: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

// Pan only as far as keeps the photo covering the viewport on that axis; a side that fits
// stays centred.
function clampAxis(offset: number, scale: number, length: number, viewport: number) {
  const overflow = (scale * length - viewport) / 2;
  return overflow <= 0 ? 0 : Math.max(-overflow, Math.min(overflow, offset));
}

/**
 * The full-screen photo's own zoom: a press zooms in at the pointer, a drag pans the zoomed
 * photo, and a press without a drag zooms back out. Enter or Space zooms at the centre, and
 * the arrow keys pan. Applied with `translate` and `scale` on the image, so it never touches
 * the popup's `transform`, which carries the opening zoom. With `onSwipe`, a horizontal touch
 * drag on the unzoomed photo calls it with 1 (next) or -1 (previous).
 */
export function useLightboxZoom<Target extends HTMLElement = HTMLImageElement>(
  photoWidth: number | undefined,
  onSwipe?: (step: 1 | -1) => void,
  viewportRef?: RefObject<HTMLElement | null>,
) {
  const [zoom, setZoom] = useState<LightboxZoom>(REST);
  const [dragging, setDragging] = useState(false);
  const imageRef = useRef<Target>(null);
  // A panel clips at its own edges. Full-screen photos can pan to the window edges.
  const viewportSize = () => ({
    width: viewportRef?.current?.clientWidth ?? window.innerWidth,
    height: viewportRef?.current?.clientHeight ?? window.innerHeight,
  });
  const press = useRef<{ id: number; x: number; y: number; from: LightboxZoom; moved: boolean; swipe: boolean } | null>(null);
  // A press that turned into a drag doesn't also count as a click.
  const suppressClick = useRef(false);
  const zoomed = zoom.scale > 1;
  /** Back to the fitted size, centred. */
  const reset = useCallback(() => setZoom(REST), []);

  const clamp = (next: LightboxZoom): LightboxZoom => {
    const image = imageRef.current;
    if (!image) return next;
    const viewport = viewportSize();
    return {
      scale: next.scale,
      x: clampAxis(next.x, next.scale, image.offsetWidth, viewport.width),
      y: clampAxis(next.y, next.scale, image.offsetHeight, viewport.height),
    };
  };

  // Zoom so the point under the pointer stays put: at rest the photo is centred, so a point
  // `d` from the centre ends up at `d × scale + offset`, and the offset is `d × (1 − scale)`.
  const toggle = (clientX: number, clientY: number) => {
    if (zoomed) {
      setZoom(REST);
      return;
    }
    const fitted = imageRef.current?.offsetWidth ?? 0;
    const native = photoWidth && fitted > 0 ? photoWidth / fitted : 0;
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, native));
    // From the photo's centre at rest, which sits above the viewport's when dots run below it.
    const rest = imageRef.current?.getBoundingClientRect();
    const dx = clientX - (rest ? rest.left + rest.width / 2 : window.innerWidth / 2);
    const dy = clientY - (rest ? rest.top + rest.height / 2 : window.innerHeight / 2);
    setZoom(clamp({ scale, x: dx * (1 - scale), y: dy * (1 - scale) }));
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const swipe = !zoomed && event.pointerType === "touch" && onSwipe !== undefined;
    if (event.button !== 0 || (!zoomed && !swipe)) return;
    press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: zoom, moved: false, swipe };
    // Optional: environments without pointer capture still pan while the pointer stays on the photo.
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = press.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (current.swipe) {
      current.moved = true;
      return;
    }
    if (!current.moved) {
      current.moved = true;
      setDragging(true);
    }
    setZoom(clamp({ scale: current.from.scale, x: current.from.x + dx, y: current.from.y + dy }));
  };

  const endPress = (event: PointerEvent<HTMLElement>) => {
    const current = press.current;
    if (!current || current.id !== event.pointerId) return;
    suppressClick.current = current.moved;
    press.current = null;
    if (current.swipe && event.type === "pointerup") {
      const dx = event.clientX - current.x;
      const dy = event.clientY - current.y;
      if (Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) onSwipe?.(dx < 0 ? 1 : -1);
    }
    setDragging(false);
  };

  const onClick = (event: MouseEvent<HTMLElement>) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    // A keyboard click has no position; zoom at the photo's centre.
    const rest = imageRef.current?.getBoundingClientRect();
    if (event.detail === 0 && rest) toggle(rest.left + rest.width / 2, rest.top + rest.height / 2);
    else toggle(event.clientX, event.clientY);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!zoomed) return;
    const step = PAN_KEYS[event.key];
    if (!step) return;
    event.preventDefault();
    const [dx, dy] = step;
    const viewport = viewportSize();
    setZoom(clamp({
      scale: zoom.scale,
      x: zoom.x + dx * viewport.width * KEY_STEP,
      y: zoom.y + dy * viewport.height * KEY_STEP,
    }));
  };

  return {
    zoom,
    reset,
    zoomed,
    dragging,
    imageRef,
    handlers: { onPointerDown, onPointerMove, onPointerUp: endPress, onPointerCancel: endPress, onClick, onKeyDown },
  };
}
