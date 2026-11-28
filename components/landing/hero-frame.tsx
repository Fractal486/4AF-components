"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { FLOATING_FRAME_SCALE } from "./floating-frame";

/** The field's scale at an artwork width, as `.stage` steps it (hero-component-preview.module.css). */
function fieldScale(width: number) {
  if (width >= 960) return 0.6;
  if (width >= 800) return 0.56;
  if (width >= 640) return 0.46;
  if (width >= 480) return 0.4;
  return 0.34;
}

type Size = { width: number; height: number };

/**
 * /hero-preview's outline of the home page's window: the part of the whole field the landing
 * card shows, with the rest dimmed. The home page is loaded out of sight in a frame the size
 * of this window, and its card measured there, so the outline matches the card at this screen
 * size. Both pages centre the field in their artwork, so the outline is the card's size
 * rescaled from the card's field scale to this one, and shrunk by the card's own enlargement
 * of the field (FloatingFrame). The pointer drift is left out.
 */
export function HeroFrameOverlay({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [viewport, setViewport] = useState<Size | null>(null);
  const [home, setHome] = useState<Size | null>(null);
  const [width, setWidth] = useState(0);

  // This page's artwork width, and the window size the hidden home page is laid out at.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      setWidth(el.offsetWidth);
      setViewport((current) =>
        current?.width === window.innerWidth && current.height === window.innerHeight
          ? current
          : { width: window.innerWidth, height: window.innerHeight },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // The card, measured inside the hidden home page whenever it changes size.
  useEffect(() => {
    const iframe = frameRef.current;
    if (!iframe || !viewport) return;
    let observer: ResizeObserver | undefined;
    let poll = 0;
    const attach = () => {
      observer?.disconnect();
      window.clearTimeout(poll);
      const win = iframe.contentWindow as (Window & typeof globalThis) | null;
      const card = win?.document.querySelector<HTMLElement>("[data-hero-artwork]");
      if (!win || !card) {
        poll = window.setTimeout(attach, 200);
        return;
      }
      const measure = () => setHome({ width: card.offsetWidth, height: card.offsetHeight });
      measure();
      observer = new win.ResizeObserver(measure);
      observer.observe(card);
    };
    iframe.addEventListener("load", attach);
    attach();
    return () => {
      iframe.removeEventListener("load", attach);
      window.clearTimeout(poll);
      observer?.disconnect();
    };
  }, [viewport]);

  const ratio = home && home.width > 0 && width > 0
    ? fieldScale(width) / fieldScale(home.width) / FLOATING_FRAME_SCALE
    : 0;

  return (
    <div ref={ref} className="relative my-auto overflow-hidden">
      {children}
      {home && ratio > 0 && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 shadow-[0_0_0_9999px_color-mix(in_oklch,var(--background)_60%,transparent)] outline outline-1 outline-foreground/25"
          style={{ width: home.width * ratio, height: home.height * ratio }}
        >
          <span className="absolute -top-6 left-0 text-2xs text-muted-foreground">
            Home page frame · {home.width} × {home.height}
          </span>
        </div>
      )}
      {viewport && (
        <iframe
          ref={frameRef}
          src="/"
          title="Home page, measured"
          aria-hidden
          tabIndex={-1}
          className="pointer-events-none invisible fixed top-0 left-0 border-0"
          style={{ width: viewport.width, height: viewport.height }}
        />
      )}
    </div>
  );
}
