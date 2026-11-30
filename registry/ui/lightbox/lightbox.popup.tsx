"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { cn, mergeStateClassName } from "@/registry/lib/cn";
import { Button } from "@/registry/ui/button/button";
import {
  lightboxBackdropVariants,
  lightboxCaptionVariants,
  lightboxChromeVariants,
  lightboxDockVariants,
  lightboxDotVariants,
  lightboxDotsVariants,
  lightboxNavVariants,
  lightboxPopupImageVariants,
  lightboxDismissVariants,
  lightboxFrameVariants,
  lightboxPopupVariants,
  lightboxPortalVariants,
  lightboxZoomVariants,
} from "./lightbox.variants";
import { useLightboxZoom } from "./lightbox.zoom";

export type LightboxSize = { width: number; height: number };

/** One photo as the full-screen view sees it: what to show, and the thumbnail it came from. */
export interface LightboxItem {
  id: string;
  src: string;
  alt: string;
  size: LightboxSize | null;
  caption?: ReactNode;
  triggerRef: RefObject<HTMLButtonElement | null>;
  popupClassName?: string;
  backdropClassName?: string;
}

/**
 * The horizontal room the photo leaves free, in rem: 1rem a side, or, with arrows beside it,
 * enough to keep it clear of them (a 1rem inset, the 34px button, and a 1rem gap).
 */
const SIDE_ROOM = { single: 2, arrows: 2 * (1 + 34 / 16 + 1) } as const;
/**
 * The room kept below the photo for the dots, in rem: a 1rem inset and their 1.25rem line.
 * The photo centres in the space above, keeping its own 1rem margin, so it clears them by 1rem.
 */
const DOTS_ROOM = 2.25;

/** The photo's full-screen width: the largest that fits the viewport, never past its own. */
function fittedWidth({ width, height }: LightboxSize, sideRoom: number, bottomRoom: number) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize || "16");
  return Math.min(width, window.innerWidth - sideRoom * rem, (window.innerHeight - (2 + bottomRoom) * rem) * (width / height));
}

/** Where the zoom between the page and the full-screen view starts or ends. */
interface ThumbnailMatch {
  /** The thumbnail's place and size, as a transform of the photo at rest. */
  transform: string;
  /** The thumbnail's corner radius, divided by the scale, so it shows at the thumbnail's size. */
  radius: string;
  /** A 1px hairline, divided by the scale, so it stays 1px on screen like the thumbnail's. */
  line: string;
  /** The thumbnail's crop, when it shows the photo cropped to another shape. */
  clip?: string;
  /**
   * With several photos, where the page's own arrows and dots sit, as translates of the
   * full-screen ones at rest: where they start opening and end closing.
   */
  docks?: { start: string; end: string; bottom: string; scale: string };
}

/**
 * The page frame's arrows and dots, as translates of the full-screen ones at rest. Each
 * full-screen control's centre is worked out from the fitted photo: the arrows 1rem plus half
 * their 34px off its sides, level with its middle; the dots' 20px line 1rem below it.
 */
function matchDocks(frame: HTMLElement, bottomRoom: number) {
  const steps = frame.querySelectorAll<HTMLElement>("[data-slot=lightbox-step]");
  const dots = frame.querySelector<HTMLElement>("[data-slot=lightbox-dots]");
  if (steps.length < 2 || !dots) return undefined;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize || "16");
  const middleY = (window.innerHeight - bottomRoom * rem) / 2;
  const centre = (element: Element) => {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };
  const previous = centre(steps[0]!);
  const next = centre(steps[1]!);
  const line = centre(dots);
  // The full-screen arrows' centres: 1rem in from the sides, level with the photo area's
  // middle; the dots' 20px line 1rem up from the bottom, centred.
  const startX = rem + 17;
  const endX = window.innerWidth - rem - 17;
  const lineY = window.innerHeight - rem - 10;
  return {
    start: `${previous.x - startX}px calc(${previous.y - middleY}px - 50%)`,
    end: `${next.x - endX}px calc(${next.y - middleY}px - 50%)`,
    bottom: `${line.x - window.innerWidth / 2}px ${line.y - lineY}px`,
    // The page's arrows are smaller (30px against 34px); the view's match them at either end.
    scale: String(steps[0]!.getBoundingClientRect().width / 34),
  };
}

/**
 * Matches the full-screen photo, at rest in the middle of the viewport, to its thumbnail: where
 * the opening zoom starts and the closing one ends. Worked out before the popup mounts (and as
 * the exit starts), so the frame that needs it already has it; measuring the mounted popup would
 * resolve its first frame first and the zoom would start elsewhere.
 *
 * A thumbnail that crops the photo (one of several, cropped to the first's shape) is matched by
 * covering it and clipping to the part it shows, so the zoom ends exactly on the crop.
 */
function matchThumbnail(item: LightboxItem, sideRoom: number, bottomRoom: number): ThumbnailMatch | undefined {
  const trigger = item.triggerRef.current;
  const thumbnail = trigger?.querySelector("img") ?? trigger;
  const natural = thumbnail instanceof HTMLImageElement && thumbnail.naturalWidth > 0
    ? { width: thumbnail.naturalWidth, height: thumbnail.naturalHeight }
    : null;
  const target = item.size ?? natural;
  if (!trigger || !thumbnail || !target) return undefined;
  const from = thumbnail.getBoundingClientRect();
  if (from.width === 0) return undefined;
  const width = fittedWidth(target, sideRoom, bottomRoom);
  const height = width * (target.height / target.width);
  const x = from.left + from.width / 2 - window.innerWidth / 2;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize || "16");
  const y = from.top + from.height / 2 - (window.innerHeight - bottomRoom * rem) / 2;
  const scale = Math.max(from.width / width, from.height / height);
  const transform = `translate(${x}px, ${y}px) scale(${scale})`;
  const insetX = (width - from.width / scale) / 2;
  const insetY = (height - from.height / scale) / 2;
  // The corners shrink with the scale; counter it, or they read square until the very end and
  // then snap to the thumbnail's rounding.
  const frame = trigger.closest<HTMLElement>("[data-slot=lightbox]") ?? trigger;
  const radius = (parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0) / scale;
  const line = `${1 / scale}px`;
  const docks = bottomRoom > 0 ? matchDocks(frame, bottomRoom) : undefined;
  if (insetX < 0.5 && insetY < 0.5) return { transform, radius: `${radius}px`, line, docks };
  return { transform, radius: `${radius}px`, line, docks, clip: `inset(${insetY}px ${insetX}px round ${radius}px)` };
}

interface LightboxViewProps {
  /** Every photo the view can show, in order. */
  items: LightboxItem[];
  /** The photo showing on the page as the view opens. */
  initialIndex: number;
  /** Called as the view moves to another photo, so the page can follow. */
  onIndexChange?: (index: number) => void;
  loop?: boolean;
}

/** The full-screen view: portal, backdrop, and the photo. Mounted fresh on every opening. */
export function LightboxView({ items, initialIndex, onIndexChange, loop = false }: LightboxViewProps) {
  return (
    <BaseDialog.Portal data-slot="lightbox-portal" className={lightboxPortalVariants()}>
      <LightboxPopup items={items} initialIndex={initialIndex} onIndexChange={onIndexChange} loop={loop} />
    </BaseDialog.Portal>
  );
}

function LightboxPopup({ items: all, initialIndex, onIndexChange, loop }: Required<Pick<LightboxViewProps, "loop">> & LightboxViewProps) {
  // The portal mounts this fresh on each opening, which also starts every opening unzoomed.
  const [index, setIndex] = useState(() => Math.min(Math.max(0, initialIndex), all.length - 1));
  const [swapped, setSwapped] = useState(false);
  const current = all[index];
  const sideRoom = all.length > 1 ? SIDE_ROOM.arrows : SIDE_ROOM.single;
  const bottomRoom = all.length > 1 ? DOTS_ROOM : 0;
  const [origin] = useState(() => (current ? matchThumbnail(current, sideRoom, bottomRoom) : undefined));
  const popupRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef(current);
  const count = all.length;
  // The swipe handler and the window's key listener reach the latest `go` through this ref.
  const goRef = useRef<(step: number) => void>(() => {});
  const { zoom, zoomed, dragging, imageRef, handlers, reset } = useLightboxZoom(
    current?.size?.width,
    count > 1 ? (step) => goRef.current(step) : undefined,
  );

  const go = (step: number) => {
    const next = loop ? (index + step + count) % count : index + step;
    if (next < 0 || next >= count || next === index) return;
    reset();
    setSwapped(true);
    setIndex(next);
    onIndexChange?.(next);
  };

  const zoomedRef = useRef(zoomed);
  useEffect(() => {
    currentRef.current = current;
    goRef.current = go;
    zoomedRef.current = zoomed;
  });

  // The page's dots, centred below the photo like the arrows beside it; the position is
  // announced in words.
  const renderDots = () => (
        <div aria-hidden className={lightboxDockVariants({ edge: "bottom" })}>
          <div data-slot="lightbox-dots" className={lightboxDotsVariants({ placement: "view" })}>
            {all.map((item, position) => (
              <span
                key={item.id}
                data-slot="lightbox-dot"
                className={cn(lightboxDotVariants(), "transition-[opacity,scale] duration-(--duration-base) ease-out")}
                style={{ "--lightbox-dot": position === index ? 1 : 0 } as CSSProperties}
              />
            ))}
          </div>
        </div>
      );


  // Arrow keys move between photos from anywhere in the view, including after a disabled
  // arrow button has dropped focus. Heard in the capture phase, because the dialog stops the
  // key before it bubbles to the document. While zoomed, the photo's own handler pans instead.
  // Stepping with the arrows is browsing, not moving focus, so it marks the popup
  // `data-arrowing` and the focused control drops its ring until Tab or a press.
  useEffect(() => {
    if (count < 2) return;
    const popup = popupRef.current;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Tab") popup?.removeAttribute("data-arrowing");
      if (zoomedRef.current || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft") goRef.current(-1);
      else if (event.key === "ArrowRight") goRef.current(1);
      else return;
      event.preventDefault();
      popup?.setAttribute("data-arrowing", "");
    };
    const onPointerDown = () => popup?.removeAttribute("data-arrowing");
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [count]);

  // Closing zooms the photo back into the thumbnail of whichever photo is showing, measured as
  // the exit starts. Base UI marks the exit with `data-ending-style`; an observer sees it before
  // the next style recalculation, so the target arrives with it and the exit transitions
  // straight there. Any zoom eases back alongside. Without a thumbnail, the exit fades in place.
  useEffect(() => {
    const popup = popupRef.current;
    if (!popup) return;
    const observer = new MutationObserver(() => {
      const item = currentRef.current;
      if (!item || !popup.hasAttribute("data-ending-style") || popup.hasAttribute("data-return") || popup.hasAttribute("data-fade")) return;
      const target = matchThumbnail(item, sideRoom, bottomRoom);
      if (!target) {
        popup.setAttribute("data-fade", "");
        return;
      }
      if (target.docks) {
        popup.style.setProperty("--lightbox-to-dock-start", target.docks.start);
        popup.style.setProperty("--lightbox-to-dock-end", target.docks.end);
        popup.style.setProperty("--lightbox-to-dock-bottom", target.docks.bottom);
        popup.style.setProperty("--lightbox-to-dock-scale", target.docks.scale);
      }
      popup.style.setProperty("--lightbox-to", target.transform);
      popup.style.setProperty("--lightbox-to-radius", target.radius);
      popup.style.setProperty("--lightbox-to-line", target.line);
      if (target.clip) popup.style.setProperty("--lightbox-to-clip", target.clip);
      popup.setAttribute("data-return", "");
      reset();
    });
    observer.observe(popup, { attributes: true, attributeFilter: ["data-ending-style"] });
    return () => observer.disconnect();
  }, [reset, sideRoom, bottomRoom]);

  if (!current) return null;
  const { size } = current;

  // The largest size that fits the viewport with a 1rem margin, never past the photo's own.
  const fit: CSSProperties | undefined = size
    ? {
        width: `min(${size.width}px, 100vw - ${sideRoom}rem, (100dvh - ${2 + bottomRoom}rem) * ${size.width / size.height})`,
        aspectRatio: `${size.width} / ${size.height}`,
      }
    : undefined;

  return (
    <>
      <BaseDialog.Backdrop
        data-slot="lightbox-backdrop"
        className={mergeStateClassName(lightboxBackdropVariants(), current.backdropClassName)}
      />
      <BaseDialog.Popup
        ref={popupRef}
        data-slot="lightbox-popup"
        data-zoomed={zoomed ? "" : undefined}
        data-dragging={dragging ? "" : undefined}
        data-multiple={count > 1 ? "" : undefined}
        aria-label={current.alt}
        // Focus the view itself, not the photo's zoom control, so opening shows no focus ring;
        // Tab reaches the control.
        initialFocus={popupRef}
        className={lightboxPopupVariants()}
        style={origin
          ? ({
              "--lightbox-from": origin.transform,
              "--lightbox-from-radius": origin.radius,
              "--lightbox-from-line": origin.line,
              "--lightbox-from-clip": origin.clip,
              "--lightbox-from-dock-start": origin.docks?.start,
              "--lightbox-from-dock-end": origin.docks?.end,
              "--lightbox-from-dock-bottom": origin.docks?.bottom,
              "--lightbox-from-dock-scale": origin.docks?.scale,
            } as CSSProperties)
          : undefined}
      >
        {/* The space around the photo: a press there closes the view. Pointer only; Escape and
            the visually hidden Close button cover the keyboard. */}
        <BaseDialog.Close aria-hidden tabIndex={-1} data-slot="lightbox-dismiss" className={lightboxDismissVariants()} />
        <div data-slot="lightbox-frame" className={cn(lightboxFrameVariants(), current.popupClassName)}>
        {/* The photo is the zoom control: a press zooms in at the pointer, a drag pans, and a
            press without a drag zooms back out. Escape or a press outside closes. */}
        <button
          type="button"
          data-slot="lightbox-zoom"
          data-zoomed={zoomed ? "" : undefined}
          data-dragging={dragging ? "" : undefined}
          aria-label={zoomed ? "Zoom out" : "Zoom in"}
          className={lightboxZoomVariants()}
          {...handlers}
        >
          {/* A plain <img>: the component installs into any React app, not only Next.js. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={current.id}
            ref={imageRef}
            src={current.src}
            alt={current.alt}
            width={size?.width}
            height={size?.height}
            draggable={false}
            data-slot="lightbox-popup-image"
            data-swapped={swapped ? "" : undefined}
            className={lightboxPopupImageVariants()}
            style={{ maxWidth: `calc(100vw - ${sideRoom}rem)`, maxHeight: `calc(100dvh - ${2 + bottomRoom}rem)`, ...fit, translate: `${zoom.x}px ${zoom.y}px`, scale: String(zoom.scale) }}
          />
        </button>
        {current.caption != null && (
          <BaseDialog.Description
            key={`caption-${current.id}`}
            data-slot="lightbox-caption"
            render={<div />}
            className={cn(lightboxChromeVariants(), lightboxCaptionVariants())}
          >
            {current.caption}
          </BaseDialog.Description>
        )}
        </div>
        {count > 1 && (
          // Beside the frame, not in it, so they travel on their own through its zoom.
          <div className="dark contents">
            {renderDots()}
            <p data-slot="lightbox-position" aria-live="polite" className="sr-only">
              Photo {index + 1} of {count}
            </p>
            <span className={lightboxDockVariants({ edge: "start" })}>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Previous photo"
                data-slot="lightbox-previous"
                disabled={!loop && index === 0}
                onClick={() => go(-1)}
                className={lightboxNavVariants()}
              >
                <ChevronLeft />
              </Button>
            </span>
            <span className={lightboxDockVariants({ edge: "end" })}>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Next photo"
                data-slot="lightbox-next"
                disabled={!loop && index === count - 1}
                onClick={() => go(1)}
                className={lightboxNavVariants()}
              >
                <ChevronRight />
              </Button>
            </span>
          </div>
        )}
        <BaseDialog.Close data-slot="lightbox-close" className="sr-only">Close</BaseDialog.Close>
      </BaseDialog.Popup>
    </>
  );
}
