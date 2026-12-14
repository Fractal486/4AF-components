"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  createRef,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { cn } from "@/registry/lib/cn";
import { prefersReducedMotion } from "@/registry/lib/reduced-motion";
import { useMergedRefs } from "@/registry/lib/refs";
import { Button } from "@/registry/ui/button/button";
import { LightboxView, type LightboxItem, type LightboxSize } from "./lightbox.popup";
import {
  lightboxDotVariants,
  lightboxDotsVariants,
  lightboxImageVariants,
  lightboxSlideVariants,
  lightboxStepVariants,
  lightboxStripVariants,
  lightboxTriggerVariants,
} from "./lightbox.variants";

/** One photo of several. */
export interface LightboxPhoto {
  src: string;
  /** Describes the photo; also names the full-screen view while it shows. */
  alt: string;
  /** Width in CSS pixels. Read from the image when omitted. */
  width?: number;
  /** Height in CSS pixels. Read from the image when omitted. */
  height?: number;
  /** Visible text over the photo's lower edge, full screen only. */
  caption?: ReactNode;
}

interface LightboxSharedProps {
  /** Controlled open state. */
  open?: boolean;
  /** Initial open state when uncontrolled. @default false */
  defaultOpen?: boolean;
  /** Called when the full-screen view opens or closes. */
  onOpenChange?: BaseDialog.Root.Props["onOpenChange"];
  /** Classes for the photo on the page. */
  className?: string;
  /** Classes for the full-screen photo's frame. */
  popupClassName?: string;
  /** Classes for the dimmed layer behind it. */
  backdropClassName?: string;
}

export interface LightboxSingleProps
  extends LightboxSharedProps,
    LightboxPhoto,
    Omit<ComponentProps<typeof BaseDialog.Trigger>, "children" | "className" | "handle" | "payload"> {
  photos?: never;
}

export interface LightboxMultipleProps
  extends LightboxSharedProps,
    Omit<ComponentProps<"div">, "children" | "className"> {
  /** Several photos shown as one: the page and the full-screen view both move between them. */
  photos: readonly LightboxPhoto[];
  /** The photo showing, controlled. */
  index?: number;
  /** The photo showing first when uncontrolled. @default 0 */
  defaultIndex?: number;
  /** Called when another photo comes into view, on the page or full screen. */
  onIndexChange?: (index: number) => void;
  /** Move from the last photo to the first and back. @default false */
  loop?: boolean;
}

export type LightboxProps = LightboxSingleProps | LightboxMultipleProps;

/**
 * Hides an element's focus ring (`data-quiet-focus`) until the person moves focus deliberately:
 * Tab, or focus leaving it. A press doesn't: the browser keeps keyboard focus as keyboard
 * focus when the focused element is pressed again, so clearing it then would draw the ring.
 * For focus that lands as a side effect of a key, like the arrow keys stepping between photos
 * or Escape handing focus back from the full-screen view,
 * where the browser would otherwise show the keyboard ring.
 */
function quietFocus(element: HTMLElement | null) {
  if (!element || element.hasAttribute("data-quiet-focus")) return;
  element.setAttribute("data-quiet-focus", "");
  const done = () => {
    element.removeAttribute("data-quiet-focus");
    element.removeEventListener("keydown", onKey, true);
    element.removeEventListener("focusout", onFocusOut);
  };
  const onKey = (event: globalThis.KeyboardEvent) => {
    if (event.key === "Tab") done();
  };
  const onFocusOut = (event: FocusEvent) => {
    // Leaving for another element; focus arriving from the view lands here first, so ignore
    // moves within the element.
    if (!element.contains(event.relatedTarget as Node | null) && event.relatedTarget !== null) done();
  };
  element.addEventListener("keydown", onKey, true);
  element.addEventListener("focusout", onFocusOut);
}

// Given dimensions win; otherwise each photo reports its natural size once it loads.
function useNaturalSizes(photos: readonly LightboxPhoto[]) {
  const [natural, setNatural] = useState<Record<number, LightboxSize>>({});
  const read = useCallback((index: number, image: HTMLImageElement | null) => {
    if (!image?.complete || image.naturalWidth === 0) return;
    setNatural((current) =>
      current[index]?.width === image.naturalWidth && current[index]?.height === image.naturalHeight
        ? current
        : { ...current, [index]: { width: image.naturalWidth, height: image.naturalHeight } });
  }, []);
  const sizes = photos.map(({ width, height }, index) => (width && height ? { width, height } : natural[index] ?? null));
  return { sizes, read };
}

/**
 * A photo that opens full screen when pressed, or several shown as one. Base UI's Dialog owns
 * focus, dismissal (Escape or a press outside the photo), scroll locking, and presence. Opening
 * zooms the photo out of its place on the page; closing shrinks it back there. Full screen, a
 * press on the photo zooms in further, and the zoomed photo pans by dragging. With `photos`,
 * the page and the full-screen view both move between them, and stay on the same photo.
 */
export function Lightbox(props: LightboxProps) {
  return props.photos ? <LightboxMultiple {...props} /> : <LightboxSingle {...props} />;
}

function LightboxSingle({
  src,
  alt,
  width,
  height,
  caption,
  className,
  open,
  defaultOpen,
  onOpenChange,
  popupClassName,
  backdropClassName,
  ref,
  ...props
}: LightboxSingleProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const mergedRef = useMergedRefs<HTMLButtonElement>(triggerRef, ref);
  const photos = useMemo(() => [{ src, alt, width, height }], [src, alt, width, height]);
  const { sizes, read } = useNaturalSizes(photos);
  const item: LightboxItem = { id, src, alt, size: sizes[0] ?? null, caption, triggerRef, popupClassName, backdropClassName };

  return (
    <BaseDialog.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={(next, details) => {
        // Closing hands focus back to the photo; keep its ring off for that.
        if (!next) quietFocus(triggerRef.current);
        onOpenChange?.(next, details);
      }}
    >
      <BaseDialog.Trigger
        ref={mergedRef}
        data-slot="lightbox"
        aria-label={`Open ${alt} full screen`}
        {...props}
        className={cn(lightboxTriggerVariants(), className)}
      >
        <LightboxImage src={src} width={width} height={height} onRead={(image) => read(0, image)} />
      </BaseDialog.Trigger>
      <LightboxView items={[item]} initialIndex={0} />
    </BaseDialog.Root>
  );
}

function LightboxMultiple({
  photos,
  index: indexProp,
  defaultIndex = 0,
  onIndexChange,
  loop = false,
  className,
  open,
  defaultOpen,
  onOpenChange,
  popupClassName,
  backdropClassName,
  style,
  onKeyDown,
  ref,
  ...props
}: LightboxMultipleProps) {
  const id = useId();
  const count = photos.length;
  const [ownIndex, setOwnIndex] = useState(defaultIndex);
  const index = Math.min(Math.max(0, indexProp ?? ownIndex), Math.max(0, count - 1));
  const setIndex = useCallback((next: number) => {
    setOwnIndex(next);
    onIndexChange?.(next);
  }, [onIndexChange]);

  const stripRef = useRef<HTMLDivElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  // The photo the strip is scrolling to on the component's own account (the arrows, the keys,
  // or the view), until it gets there.
  const scrollingTo = useRef<number | null>(null);
  // The dots' lit state comes from the scroll; React only sets where they start, once, so an
  // index change from the arrows can't jump them ahead of the scroll.
  const [firstIndex] = useState(index);
  // One stable ref object per photo, for the view to measure the thumbnail it returns to.
  const slideRefs = useMemo(() => Array.from({ length: count }, () => createRef<HTMLButtonElement>()), [count]);
  const { sizes, read } = useNaturalSizes(photos);
  const first = sizes[0];

  const items: LightboxItem[] = photos.map((photo, position) => ({
    id: `${id}-${position}`,
    src: photo.src,
    alt: photo.alt,
    size: sizes[position] ?? null,
    caption: photo.caption,
    triggerRef: slideRefs[position] as RefObject<HTMLButtonElement | null>,
    popupClassName,
    backdropClassName,
  }));

  // Keep the strip on the photo showing. Scrolling the strip itself sets the index (below), so
  // this only moves it when the index changed elsewhere: the arrows, the keys, or the view.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || strip.clientWidth === 0) return;
    const target = index * strip.clientWidth;
    if (Math.abs(strip.scrollLeft - target) < 1) return;
    const instant = strip.closest("[data-lightbox-open]") !== null
      || prefersReducedMotion(strip.ownerDocument.defaultView);
    // Until the strip arrives, positions on the way (including the one it leaves from) are not
    // a new choice of photo.
    scrollingTo.current = index;
    strip.scrollTo({ left: target, behavior: instant ? "instant" : "smooth" });
  }, [index]);

  // A swipe, trackpad scroll, or shift-wheel on the strip settles on a photo; that photo is
  // now the one showing. Meanwhile the dots follow the scroll itself, frame by frame: each
  // lights by how close its photo is to the frame (`--lightbox-dot`, 0–1), so a drag hands the
  // light from one dot to the next as it goes, rather than jumping once the strip settles.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    let frame = 0;
    const settle = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (strip.clientWidth === 0) return;
        const progress = strip.scrollLeft / strip.clientWidth;
        dotsRef.current?.querySelectorAll<HTMLElement>("[data-slot=lightbox-dot]").forEach((dot, position) => {
          dot.style.setProperty("--lightbox-dot", String(Math.max(0, 1 - Math.abs(progress - position))));
        });
        const settled = Math.round(progress);
        if (Math.abs(strip.scrollLeft - settled * strip.clientWidth) > 1) return;
        if (scrollingTo.current !== null) {
          if (settled === scrollingTo.current) scrollingTo.current = null;
          return;
        }
        if (settled !== index) setIndex(settled);
      });
    };
    strip.addEventListener("scrollend", settle);
    strip.addEventListener("scroll", settle, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      strip.removeEventListener("scrollend", settle);
      strip.removeEventListener("scroll", settle);
    };
  }, [index, setIndex]);

  const step = (delta: number) => {
    const next = loop ? (index + delta + count) % count : index + delta;
    if (next >= 0 && next < count && next !== index) setIndex(next);
  };

  // Stepping with the arrows is browsing, not moving focus, so the focus ring stays off.
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || count < 2) return;
    if (event.key === "ArrowLeft") step(-1);
    else if (event.key === "ArrowRight") step(1);
    else return;
    event.preventDefault();
    quietFocus(event.currentTarget);
  };
  const frameRef = useRef<HTMLDivElement>(null);
  const mergedFrameRef = useMergedRefs<HTMLDivElement>(frameRef, ref as Ref<HTMLDivElement>);

  // Whether the view is up, from the moment it opens until its closing zoom has finished:
  // the page keeps its arrows showing all that time, so the view's arrows land on them.
  const [presentState, setPresent] = useState(defaultOpen ?? false);
  const present = (open ?? false) || presentState;

  return (
    <BaseDialog.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={(next, details) => {
        if (next) setPresent(true);
        // Closing hands focus back to the frame's photo; keep its ring off for that.
        if (!next) quietFocus(frameRef.current);
        onOpenChange?.(next, details);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) setPresent(false);
      }}
    >
      <div
        ref={mergedFrameRef}
        data-slot="lightbox"
        data-lightbox-open={present ? "" : undefined}
        role="group"
        aria-roledescription="carousel"
        aria-label={`${count} photos`}
        {...props}
        onKeyDown={keys}
        className={cn(lightboxTriggerVariants({ multiple: true }), className)}
        style={{ ...(first ? { aspectRatio: `${first.width} / ${first.height}` } : undefined), ...style } as CSSProperties}
      >
        <div ref={stripRef} data-slot="lightbox-strip" className={lightboxStripVariants()}>
          {photos.map((photo, position) => (
            <BaseDialog.Trigger
              key={position}
              ref={slideRefs[position]}
              data-slot="lightbox-slide"
              aria-label={`Open ${photo.alt} full screen, photo ${position + 1} of ${count}`}
              // Only the photo showing is in the tab order; the arrows reach the rest.
              tabIndex={position === index ? 0 : -1}
              className={lightboxSlideVariants()}
            >
              <LightboxImage
                src={photo.src}
                width={photo.width}
                height={photo.height}
                cover
                onRead={(image) => read(position, image)}
              />
            </BaseDialog.Trigger>
          ))}
        </div>
        {count > 1 && (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              pressScale={false}
              aria-label="Previous photo"
              data-slot="lightbox-step"
              disabled={!loop && index === 0}
              onClick={() => step(-1)}
              className={lightboxStepVariants({ side: "start" })}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              pressScale={false}
              aria-label="Next photo"
              data-slot="lightbox-step"
              disabled={!loop && index === count - 1}
              onClick={() => step(1)}
              className={lightboxStepVariants({ side: "end" })}
            >
              <ChevronRight />
            </Button>
            <div ref={dotsRef} aria-hidden data-slot="lightbox-dots" className={lightboxDotsVariants()}>
              {photos.map((photo, position) => (
                <span
                  key={position}
                  data-slot="lightbox-dot"
                  data-current={position === index ? "" : undefined}
                  className={lightboxDotVariants()}
                  style={{ "--lightbox-dot": position === firstIndex ? 1 : 0 } as CSSProperties}
                />
              ))}
            </div>
          </>
        )}
      </div>
      <LightboxView items={items} initialIndex={index} onIndexChange={setIndex} loop={loop} />
    </BaseDialog.Root>
  );
}

function LightboxImage({
  src,
  width,
  height,
  cover = false,
  onRead,
}: {
  src: string;
  width?: number;
  height?: number;
  cover?: boolean;
  onRead: (image: HTMLImageElement | null) => void;
}) {
  return (
    // A plain <img>: the component installs into any React app, not only Next.js. The
    // trigger carries the label, so the image itself is decorative here.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={onRead}
      src={src}
      alt=""
      width={width}
      height={height}
      onLoad={(event) => onRead(event.currentTarget)}
      draggable={false}
      data-slot="lightbox-image"
      className={lightboxImageVariants({ cover })}
    />
  );
}
