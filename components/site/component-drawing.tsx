"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { InlineLink } from "@/components/inline-link";
import type { ComponentDrawing as Drawing, FilmBorder } from "@/lib/drawings";
import { FILM_HEIGHT, FILM_WIDTH } from "@/lib/film-size";
import { cn } from "@/registry/lib/cn";
import { LoadingIndicator } from "@/registry/lib/loader";
import { prefersReducedMotion, subscribeReducedMotion } from "@/registry/lib/reduced-motion";
import { Dialog, DialogBackdrop, DialogPortal, DialogTitle, DialogTrigger } from "@/registry/ui/dialog/dialog";
import { lightboxZoomVariants } from "@/registry/ui/lightbox/lightbox.variants";
import { useLightboxZoom } from "@/registry/ui/lightbox/lightbox.zoom";

interface ComponentDrawingProps extends Drawing {
  title: string;
}

const DEFAULT_FILM_BORDER: FilmBorder = [69, 17, 822, 506];
const SHEET_BORDER = 1660 / 1700;
// Leave room for the camera to settle before the border reaches its final position.
const PREVIEW_BORDER = 0.95;

export function ComponentDrawing({ title, svg, sheetUrl, filmUrl, filmBorder }: ComponentDrawingProps) {
  // Keep the server and hydration markup identical, then follow the device preference.
  // This also swaps the film for its sheet when reduced motion changes while open.
  const reduceMotion = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
  const [previewHidden, setPreviewHidden] = useState(false);
  const [completedFilm, setCompletedFilm] = useState<string>();
  const previewRef = useRef<HTMLSpanElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  // The frame stays still while its popup animates, so its bounds are also accurate
  // if the viewport changes or the user closes partway through the opening zoom.
  const alignWithPreview = useCallback((popup: HTMLDivElement | null) => {
    popupRef.current = popup;
    const frame = popup?.parentElement?.getBoundingClientRect();
    const preview = previewRef.current?.getBoundingClientRect();
    if (!popup || !frame?.width || !preview?.width) return;
    popup.style.setProperty("--from-x", `${preview.left - frame.left + (preview.width - frame.width) / 2}px`);
    popup.style.setProperty("--from-y", `${preview.top - frame.top + (preview.height - frame.height) / 2}px`);
    popup.style.setProperty("--from-scale", String(preview.width / (frame.width * SHEET_BORDER)));
    // Commit the measured thumbnail pose before Base UI clears the starting style next frame.
    if (popup.hasAttribute("data-starting-style")) popup.getBoundingClientRect();
  }, []);

  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) {
          setCompletedFilm(filmUrl);
          setPreviewHidden(true);
        }
        alignWithPreview(popupRef.current);
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setPreviewHidden(false);
      }}
    >
      <DialogTrigger
        aria-label={`Open the ${title} drawing`}
        className="not-prose isolate mb-10 grid aspect-[1700/1060] w-full shrink-0 cursor-zoom-in place-items-center overflow-hidden rounded-[3px] bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring lg:mb-5"
      >
        <span
          ref={previewRef}
          className="relative block aspect-[1660/1020]"
          style={{ width: `${PREVIEW_BORDER * 100}%`, visibility: previewHidden ? "hidden" : undefined }}
        >
          {filmUrl && filmUrl !== completedFilm && !reduceMotion ? (
            <Film key={filmUrl} src={filmUrl} border={filmBorder ?? DEFAULT_FILM_BORDER} svg={svg} />
          ) : <SheetPreview svg={svg} />}
        </span>
      </DialogTrigger>
      <DialogPortal>
        {/* Pressing around the drawing closes it, so it shows the zoom-out cursor. */}
        <DialogBackdrop className="cursor-zoom-out" />
        <div className="pointer-events-none fixed inset-0 z-50 m-auto h-fit w-(--w) [--w:min(calc(100vw-2rem),110rem,calc((100dvh-2rem)*1700/1060))]">
          <BaseDialog.Popup
            ref={alignWithPreview}
            className={cn(
              "group/drawing pointer-events-auto relative",
              "overflow-hidden rounded-[calc(var(--w)*36/1700)] bg-background shadow-overlay-drop outline-none",
              "translate-0 scale-100 opacity-100 transition-[opacity,scale,translate]",
              "duration-(--duration-slower) ease-(--ease-panel)",
              "data-starting-style:transition-none data-starting-style:translate-x-(--from-x) data-starting-style:translate-y-(--from-y) data-starting-style:scale-(--from-scale)",
              "data-ending-style:translate-x-(--from-x) data-ending-style:translate-y-(--from-y) data-ending-style:scale-(--from-scale)",
              "motion-reduce:transition-[opacity] motion-reduce:data-starting-style:translate-0 motion-reduce:data-starting-style:scale-100 motion-reduce:data-starting-style:opacity-0",
              "motion-reduce:data-ending-style:translate-0 motion-reduce:data-ending-style:scale-100 motion-reduce:data-ending-style:opacity-0",
            )}
          >
            <DialogTitle className="sr-only">{title} · dimensional drawing</DialogTitle>
            {/* A second copy on the page: its marker and pattern ids get their own prefix. */}
            <ZoomableSheet svg={svg.replace(/(\sid="|\s(?:xlink:)?href="#|url\(#)/g, "$1dialog-")} />
            <SheetLink href={sheetUrl} />
          </BaseDialog.Popup>
        </div>
      </DialogPortal>
    </Dialog>
  );
}

/**
 * The full-screen drawing zooms and pans as a Lightbox photo does, with its hook: a press zooms
 * in at the pointer, a drag pans, and a press without a drag zooms back out; Enter or Space
 * zooms at the centre and the arrow keys pan. The popup clips it to the sheet. Closing eases
 * any zoom back as the sheet shrinks into the page.
 */
function ZoomableSheet({ svg }: { svg: string }) {
  const viewportRef = useRef<HTMLButtonElement>(null);
  const { zoom, zoomed, dragging, imageRef, handlers } = useLightboxZoom<HTMLSpanElement>(1700, undefined, viewportRef);
  return (
    <button
      ref={viewportRef}
      type="button"
      data-zoomed={zoomed ? "" : undefined}
      data-dragging={dragging ? "" : undefined}
      aria-label={zoomed ? "Zoom out" : "Zoom in"}
      className={cn(lightboxZoomVariants(), "w-full rounded-none")}
      {...handlers}
    >
      <span
        ref={imageRef}
        className="block transition-[translate,scale] duration-(--duration-slower) ease-out group-data-dragging/lightbox-zoom:transition-none group-data-ending-style/drawing:[translate:0_0]! group-data-ending-style/drawing:[scale:1]!"
        style={{ translate: `${zoom.x}px ${zoom.y}px`, scale: String(zoom.scale) }}
      >
        <Sheet svg={svg} />
      </span>
    </button>
  );
}

function Sheet({ svg }: { svg: string }) {
  return (
    <span
      className="block [&_svg]:block [&_svg]:h-auto [&_svg]:w-full"
      // Generated from our own sheet by scripts/build-drawings.mjs.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function SheetPreview({ svg }: { svg: string }) {
  return (
    <span className="absolute top-1/2 left-1/2 block -translate-1/2" style={{ width: `${100 / SHEET_BORDER}%` }}>
      <Sheet svg={svg} />
    </span>
  );
}

function SheetLink({ href }: { href: string }) {
  const ref = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const link = ref.current;
    const sheet = link?.parentElement?.querySelector("svg");
    if (!link || !sheet) return;

    // Keep the link on the bottom frame line. Slide it left only when a drawing
    // annotation occupies that part of the frame at the current zoom.
    const place = () => {
      const frame = sheet.getBoundingClientRect();
      if (!frame.width) return;
      link.removeAttribute("data-compact");
      const label = link.getBoundingClientRect();
      const notes = Array.from(sheet.querySelectorAll("text"), (text) => text.getBoundingClientRect())
        .filter((box) => box.bottom > label.top && box.top < label.bottom)
        .sort((a, b) => b.right - a.right);
      const rightEdge = (width: number) => {
        let edge = frame.right - frame.width * 0.03;
        for (const note of notes) {
          if (note.right > edge - width && note.left < edge) edge = note.left;
        }
        return edge;
      };
      let right = rightEdge(label.width);
      if (right - label.width < frame.left + frame.width * 0.03) {
        link.setAttribute("data-compact", "");
        right = rightEdge(link.getBoundingClientRect().width);
      }
      link.style.right = `${((frame.right - right) / frame.width) * 100}%`;
    };
    const observer = new ResizeObserver(place);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [href]);

  return (
    <InlineLink
      ref={ref}
      href={href}
      aria-label="Open sheet"
      target="_blank"
      rel="noopener noreferrer"
      className="absolute right-[3%] bottom-[max(1px,calc(var(--w)*20/1700-0.5lh))] bg-background px-1 text-xs leading-none whitespace-nowrap text-muted-foreground no-underline hover:text-foreground hover:underline hover:decoration-foreground data-compact:[&>span]:hidden"
    >
      <span>Open sheet </span>↗
    </InlineLink>
  );
}

/**
 * Plays once, the first time it is visible: the docs sit behind a tab, or below the demo.
 * Once it ends, the vector sheet takes over: the 960 × 540 film is soft at rest, and its
 * closing frame lines up with the sheet, so the film just fades off it.
 */
function Film({ src, border: [x, y, width, height], svg }: { src: string; border: FilmBorder; svg: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playback, setPlayback] = useState<"waiting" | "playing" | "ended" | "failed">("waiting");

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || !video.isConnected || prefersReducedMotion()) return;
      observer.disconnect();
      video.src = src;
      void video.play().catch(() => setPlayback("failed"));
    }, { threshold: 0.5 });
    observer.observe(video.closest("button") ?? video);
    return () => observer.disconnect();
  }, [src]);

  // Scale and position the complete video so its measured closing border fills the parent.
  return (
    <>
      {(playback === "failed" || playback === "ended") && <SheetPreview svg={svg} />}
      {/* The film loads only once it is in view; until its first frame plays, a loader holds
          the empty sheet. */}
      {playback === "waiting" && (
        <span className="absolute inset-0 grid place-items-center">
          <LoadingIndicator className="size-5 text-muted-foreground" />
        </span>
      )}
      <noscript><SheetPreview svg={svg} /></noscript>
      <video
        ref={ref}
        aria-hidden
        muted
        playsInline
        preload="none"
        onPlaying={() => setPlayback("playing")}
        onEnded={() => setPlayback("ended")}
        onError={() => setPlayback("failed")}
        className={cn("absolute block max-w-none object-fill mix-blend-multiply dark:mix-blend-screen dark:invert", playback !== "playing" && "opacity-0", playback === "ended" && "transition-[opacity] duration-(--duration-slow) ease-out")}
        style={{
          left: `${(-x / width) * 100}%`,
          top: `${(-y / height) * 100}%`,
          width: `${(FILM_WIDTH / width) * 100}%`,
          height: `${(FILM_HEIGHT / height) * 100}%`,
        }}
      />
    </>
  );
}
