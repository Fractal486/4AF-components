"use client";

import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { useEffect, useRef, useState } from "react";
import { useBlueprintPreviewsEnabled } from "@/lib/blueprint-preview-preference";
import { cn } from "@/registry/lib/cn";

/** Shared by every rail link, so one card follows the pointer from label to label. */
export type BlueprintHandle = BaseTooltip.Handle<string>;
export const createBlueprintHandle = () => BaseTooltip.createHandle<string>();

/** Blueprint SVG text by URL, fetched once per page load. */
const sources = new Map<string, Promise<string>>();

export function loadBlueprint(url: string, priority: RequestPriority = "auto") {
  let source = sources.get(url);
  if (!source) {
    source = fetch(url, { priority }).then((response) => {
      if (!response.ok) throw new Error(`Blueprint ${url} failed with ${response.status}`);
      return response.text();
    });
    // A failed fetch is retried on the next hover rather than cached.
    source.catch(() => sources.delete(url));
    sources.set(url, source);
  }
  return source;
}

/** Blueprints fetched together in each idle period. */
const PRELOAD_BATCH = 4;

/**
 * Fetches every blueprint once the browser is idle, so a hover plays at once instead of
 * waiting on the network. Low priority, a few at a time between idle periods, so it never
 * competes with the page itself. Skipped where nothing hovers: the card never opens there.
 */
function usePreloadedBlueprints(urls: readonly string[], enabled: boolean) {
  useEffect(() => {
    if (!enabled || urls.length === 0) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    const idle = (callback: () => void) =>
      typeof window.requestIdleCallback === "function"
        ? window.requestIdleCallback(callback, { timeout: 2000 })
        : window.setTimeout(callback, 200);
    const cancelIdle = (id: number) =>
      typeof window.cancelIdleCallback === "function"
        ? window.cancelIdleCallback(id)
        : window.clearTimeout(id);

    const queue = urls.filter((url) => !sources.has(url));
    let pending: number | undefined;
    let cancelled = false;
    const next = () => {
      const batch = queue.splice(0, PRELOAD_BATCH);
      if (cancelled || batch.length === 0) return;
      void Promise.allSettled(batch.map((url) => loadBlueprint(url, "low"))).then(() => {
        if (!cancelled) pending = idle(next);
      });
    };
    pending = idle(next);
    return () => {
      cancelled = true;
      if (pending !== undefined) cancelIdle(pending);
    };
  }, [urls, enabled]);
}


/**
 * Plays `url` from its first frame, again whenever `play` changes.
 *
 * An `<img>` keeps each SVG's stylesheet sealed off from the page (several use bare
 * selectors such as `text`), but browsers share one animation timeline between every image
 * of the same URL, so a remounted `<img src={url}>` shows the finished frame. Each play
 * gets its own blob URL of the same text instead.
 *
 * The drawing on screen stays until the next one has loaded, so moving between labels
 * swaps one for the other without the card emptying in between.
 */
function BlueprintPlayer({ url, play }: { url: string; play: number }) {
  const [shown, setShown] = useState<string>();
  const [pending, setPending] = useState<string>();

  useEffect(() => {
    let objectUrl: string | undefined;
    let cancelled = false;
    loadBlueprint(url)
      .then((text) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
        setPending(objectUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      // Revoking only stops new loads; an image that has already loaded keeps its drawing.
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, play]);

  // One keyed list, so the pending image becomes the shown one without remounting.
  return [shown, pending].map((src) =>
    src ? (
      // A blob URL has nothing for next/image to optimize.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={src}
        src={src}
        alt=""
        onLoad={
          src === pending
            ? () => {
                setShown(src);
                setPending(undefined);
              }
            : undefined
        }
        // The drawings vary in aspect; each is fitted inside the fixed card at its own
        // proportions, on the card's matching ground. They are drawn light on dark; the light
        // theme inverts them, and the hue turn keeps any tint the inversion would flip.
        className={cn(
          "absolute inset-0 size-full object-contain invert hue-rotate-180 dark:invert-0 dark:hue-rotate-0",
          src === pending && "opacity-0",
        )}
      />
    ) : null,
  );
}

/**
 * Opens the card for the row that scrolls under a still pointer. Browsers send no hover events
 * while a scroll is in progress, so without this a card closed over a section label stays shut
 * across every row that passes under the pointer until the scroll ends.
 */
function useScrollHover(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let pointer: { x: number; y: number } | undefined;
    let frame: number | undefined;
    const onPointer = (event: PointerEvent) => {
      pointer = event.pointerType === "mouse" ? { x: event.clientX, y: event.clientY } : undefined;
    };
    const check = () => {
      frame = undefined;
      if (!pointer) return;
      const trigger = document
        .elementFromPoint(pointer.x, pointer.y)
        ?.closest<HTMLElement>("[data-blueprint-trigger]");
      if (!trigger || trigger.hasAttribute("data-popup-open")) return;
      // The hover a mouse would have sent, at the pointer: Base UI opens the card as for any
      // hover and keeps it on the cursor, which opening through the handle wouldn't.
      const init = { bubbles: true, cancelable: true, clientX: pointer.x, clientY: pointer.y, view: window };
      trigger.dispatchEvent(new PointerEvent("pointerover", { ...init, pointerType: "mouse" }));
      trigger.dispatchEvent(new PointerEvent("pointerenter", { ...init, bubbles: false, pointerType: "mouse" }));
      trigger.dispatchEvent(new MouseEvent("mouseover", init));
      trigger.dispatchEvent(new MouseEvent("mouseenter", { ...init, bubbles: false }));
      trigger.dispatchEvent(new PointerEvent("pointermove", { ...init, pointerType: "mouse" }));
      trigger.dispatchEvent(new MouseEvent("mousemove", init));
    };
    const onScroll = () => {
      frame ??= requestAnimationFrame(check);
    };
    document.addEventListener("pointermove", onPointer, { passive: true });
    // Scroll events don't bubble; capturing at the document hears the rail's own.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointermove", onPointer);
      document.removeEventListener("scroll", onScroll, { capture: true });
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [enabled]);
}

/**
 * The hovered component's blueprint, beside the cursor. It opens without delay, follows the
 * pointer while it is over a label, and closes as soon as the pointer is anywhere else. The
 * drawing restarts on every label, and on every return to the same one.
 */
export function BlueprintCard({
  handle,
  urls,
}: {
  handle: BlueprintHandle;
  /** Every blueprint the rail links to, fetched ahead of the first hover. */
  urls: readonly string[];
}) {
  const [plays, setPlays] = useState(0);
  // Closing, the card is pinned where it is on screen, so a scroll that moves the pointer off
  // a label fades it out in place instead of carrying it along while it fades.
  const positionerRef = useRef<HTMLDivElement>(null);
  // The label the card is showing, until it has finished closing. Scrolling the rail under a
  // still pointer reports the card open again on the same label; the drawing carries on
  // rather than restarting, since the card never left. Only a new label, or a return after
  // the card has gone, plays it again.
  const showing = useRef<Element | undefined>(undefined);
  // Switched in the search palette; disabled, the triggers stay plain links.
  const enabled = useBlueprintPreviewsEnabled();
  usePreloadedBlueprints(urls, enabled);
  useScrollHover(enabled);

  return (
    <BaseTooltip.Root
      handle={handle}
      disabled={!enabled}
      trackCursorAxis="both"
      disableHoverablePopup
      onOpenChange={(next, { trigger }) => {
        const positioner = positionerRef.current;
        if (positioner) {
          if (next) {
            delete positioner.dataset.pinned;
          } else {
            const rect = positioner.getBoundingClientRect();
            positioner.style.setProperty("--pinned-x", `${rect.left}px`);
            positioner.style.setProperty("--pinned-y", `${rect.top}px`);
            positioner.dataset.pinned = "";
          }
        }
        if (next) {
          if (!trigger || trigger !== showing.current) setPlays((count) => count + 1);
          showing.current = trigger;
        }
      }}
      onOpenChangeComplete={(next) => {
        if (!next) showing.current = undefined;
      }}
    >
      {({ payload }) => (
        <BaseTooltip.Portal>
          <BaseTooltip.Positioner
            side="right"
            sideOffset={20}
            collisionPadding={16}
            ref={positionerRef}
            className="pointer-events-none z-50 data-pinned:fixed! data-pinned:top-(--pinned-y)! data-pinned:left-(--pinned-x)! data-pinned:transform-none!"
          >
            <BaseTooltip.Popup
              className={cn(
                // One fixed size for every drawing. The ground is the blueprints' own baked-in
                // `#060606`, or its inversion `#f9f9f9` in the light theme, not a theme token,
                // so letterboxing stays invisible when the theme's background changes.
                "relative aspect-[8/5] w-52 overflow-hidden rounded-md bg-[oklch(0.982_0_0)] dark:bg-[oklch(0.120_0_0)]",
                "shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_14px_30px_-12px_rgba(0,0,0,0.25)]",
                "dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_14px_30px_-12px_rgba(0,0,0,0.6)]",
                // Fades in from the cursor; leaves with a fade and blur rather than retracing
                // the entrance.
                "origin-[var(--transform-origin)] blur-0",
                "transition-[opacity,scale,filter] duration-(--duration-fast) ease-out",
                "data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
                "data-[ending-style]:opacity-0 data-[ending-style]:blur-[3px]",
              )}
            >
              {payload && <BlueprintPlayer url={payload} play={plays} />}
            </BaseTooltip.Popup>
          </BaseTooltip.Positioner>
        </BaseTooltip.Portal>
      )}
    </BaseTooltip.Root>
  );
}
