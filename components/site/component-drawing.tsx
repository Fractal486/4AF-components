"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { InlineLink } from "@/components/inline-link";
import type { ComponentDrawing as Drawing, FilmBorder } from "@/lib/drawings";
import { cn } from "@/registry/lib/cn";
import { prefersReducedMotion, subscribeReducedMotion } from "@/registry/lib/reduced-motion";
import { Dialog, DialogBackdrop, DialogPortal, DialogTitle, DialogTrigger } from "@/registry/ui/dialog/dialog";
import { lightboxZoomVariants } from "@/registry/ui/lightbox/lightbox.variants";
import { useLightboxZoom } from "@/registry/ui/lightbox/lightbox.zoom";

interface ComponentDrawingProps extends Drawing {
  title: string;
}

const DEFAULT_FILM_BORDER: FilmBorder = [138, 34, 1644, 1012];
const SHEET_BORDER = 1660 / 1700;
// Leave room for the camera to settle before the border reaches its final position.
const PREVIEW_BORDER = 0.95;

export function ComponentDrawing({ title, svg, sheetUrl, filmUrl, filmBorder }: ComponentDrawingProps) {
  // Keep the server and hydration markup identical, then follow the device preference.
  // This also swaps the film for its sheet when reduced motion changes while open.
  const reduceMotion = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
  const [from, setFrom] = useState<CSSProperties>();
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Measured on opening, before the popup renders, and again as it closes: its starting and
  // ending styles place it over the image on the page, so it enlarges from there and shrinks
  // back into it. The popup's width is the same formula as its `--w` class.
  const measure = () => {
    if (!triggerRef.current) return;
    const image = triggerRef.current.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const width = Math.min(window.innerWidth - 2 * rem, 110 * rem, ((window.innerHeight - 2 * rem) * 1700) / 1060);
    setFrom({
      "--from-x": `${image.left + image.width / 2 - window.innerWidth / 2}px`,
      "--from-y": `${image.top + image.height / 2 - window.innerHeight / 2}px`,
      "--from-scale": (image.width * PREVIEW_BORDER) / (width * SHEET_BORDER),
    } as CSSProperties);
  };

  return (
    <Dialog onOpenChange={measure}>
      <DialogTrigger
        ref={triggerRef}
        aria-label={`Open the ${title} drawing`}
        className="not-prose isolate mb-10 grid aspect-[1700/1060] w-full cursor-zoom-in place-items-center overflow-hidden rounded-[3px] bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="relative block aspect-[1660/1020]" style={{ width: `${PREVIEW_BORDER * 100}%` }}>
          {filmUrl && !reduceMotion ? (
            <Film key={filmUrl} src={filmUrl} border={filmBorder ?? DEFAULT_FILM_BORDER} svg={svg} />
          ) : <SheetPreview svg={svg} />}
        </span>
      </DialogTrigger>
      <DialogPortal>
        {/* Pressing around the drawing closes it, so it shows the zoom-out cursor. */}
        <DialogBackdrop className="cursor-zoom-out" />
        <BaseDialog.Popup
          style={from}
          className={cn(
            "group/drawing",
            // 1700×1060 sheet, as large as the viewport allows. The corner is concentric with
            // the sheet's drawn border: its radius 16 plus its inset 20, in sheet units.
            // Centred by margins, so translate is free for the entrance.
            "[--w:min(calc(100vw-2rem),110rem,calc((100dvh-2rem)*1700/1060))]",
            "fixed inset-0 z-50 m-auto h-fit w-(--w)",
            "overflow-hidden rounded-[calc(var(--w)*36/1700)] bg-background shadow-overlay-drop outline-none",
            // The image on the page enlarges into the dialog on the panel curve, whose movement
            // stays visible (the expo ease-out spends it in two frames). It starts dimmed as
            // the backdrop dims the film beneath it (black at 50%), and brightens as it grows.
            // Closing shrinks it back into the image, as the Lightbox does, at full brightness:
            // the image it lands on is undimmed by then.
            "translate-0 scale-100 opacity-100 blur-none brightness-100 transition-[opacity,scale,translate,filter]",
            "duration-(--duration-slower) ease-(--ease-panel)",
            "data-starting-style:translate-x-(--from-x) data-starting-style:translate-y-(--from-y) data-starting-style:scale-(--from-scale) data-starting-style:brightness-50",
            "data-ending-style:translate-x-(--from-x) data-ending-style:translate-y-(--from-y) data-ending-style:scale-(--from-scale)",
            "motion-reduce:transition-[opacity] motion-reduce:data-starting-style:translate-0 motion-reduce:data-starting-style:scale-100 motion-reduce:data-starting-style:brightness-100 motion-reduce:data-starting-style:opacity-0",
            "motion-reduce:data-ending-style:translate-0 motion-reduce:data-ending-style:scale-100 motion-reduce:data-ending-style:brightness-100 motion-reduce:data-ending-style:opacity-0",
          )}
        >
          <DialogTitle className="sr-only">{title} · dimensional drawing</DialogTitle>
          {/* A second copy on the page: its marker and pattern ids get their own prefix. */}
          <ZoomableSheet svg={svg.replace(/(\sid="|\s(?:xlink:)?href="#|url\(#)/g, "$1dialog-")} />
          <SheetLink href={sheetUrl} />
        </BaseDialog.Popup>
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
  const { zoom, zoomed, dragging, imageRef, handlers } = useLightboxZoom<HTMLSpanElement>(1700);
  return (
    <button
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

/** Plays once, the first time it is visible: the docs sit behind a tab, or below the demo. */
function Film({ src, border: [x, y, width, height], svg }: { src: string; border: FilmBorder; svg: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [hasFrame, setHasFrame] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || !video.isConnected || prefersReducedMotion()) return;
      observer.disconnect();
      video.src = src;
      void video.play().catch(() => setHasFrame(false));
    }, { threshold: 0.5 });
    observer.observe(video.closest("button") ?? video);
    return () => observer.disconnect();
  }, [src]);

  // Scale and position the complete video so its measured closing border fills the parent.
  return (
    <>
      {!hasFrame && <SheetPreview svg={svg} />}
      <video
        ref={ref}
        aria-hidden
        muted
        playsInline
        preload="none"
        onPlaying={() => setHasFrame(true)}
        onError={() => setHasFrame(false)}
        className={cn("absolute block max-w-none object-fill mix-blend-multiply dark:mix-blend-screen dark:invert", !hasFrame && "opacity-0")}
        style={{
          left: `${(-x / width) * 100}%`,
          top: `${(-y / height) * 100}%`,
          width: `${(1920 / width) * 100}%`,
          height: `${(1080 / height) * 100}%`,
        }}
      />
    </>
  );
}
