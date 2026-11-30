"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArticleColumn } from "@/components/site/article-column";
import { PAGE_FRAME_COLUMNS, PAGE_FRAME_CONTENT } from "@/components/site/page-frame-layout";
import { CATALOG_ARTWORK_SIZE } from "@/components/site/component-field";
import { FLOATING_FRAME_SCALE } from "./floating-frame";

/** The field's scale at an artwork width, as `.stage` steps it (hero-component-preview.module.css). */
function fieldScale(width: number) {
  if (width >= 960) return 0.6;
  if (width >= 800) return 0.56;
  if (width >= 640) return 0.46;
  if (width >= 480) return 0.4;
  return 0.34;
}

/**
 * Outline the catalog card on the larger preview. A layout-only copy of the
 * catalog column gives us its dimensions without loading a second page.
 */
export function HeroFrameOverlay({ children }: { children: ReactNode }) {
  const preview = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<{ width: number; height: number; scale: number } | null>(null);

  useEffect(() => {
    const artwork = preview.current;
    const catalog = card.current;
    if (!artwork || !catalog) return;
    const measure = () => {
      const width = catalog.offsetWidth;
      setFrame({
        width,
        height: catalog.offsetHeight,
        scale: fieldScale(artwork.offsetWidth) / fieldScale(width) / FLOATING_FRAME_SCALE,
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(artwork);
    observer.observe(catalog);
    measure();
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={preview} className="relative my-auto overflow-hidden">
      {children}
      <div aria-hidden className="pointer-events-none invisible fixed inset-x-0 top-0 lg:ps-[17rem]">
        <ArticleColumn>
          <div className={PAGE_FRAME_COLUMNS}>
            <div className={PAGE_FRAME_CONTENT}>
              <div ref={card} className={CATALOG_ARTWORK_SIZE} />
            </div>
          </div>
        </ArticleColumn>
      </div>
      {frame && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 shadow-[0_0_0_9999px_color-mix(in_oklch,var(--background)_60%,transparent)] outline outline-1 outline-foreground/25"
          style={{ width: frame.width * frame.scale, height: frame.height * frame.scale }}
        >
          <span className="absolute -top-6 left-0 text-2xs text-muted-foreground">
            Catalog frame &middot; {frame.width} &times; {frame.height}
          </span>
        </div>
      )}
    </div>
  );
}
