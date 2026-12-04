"use client";

import { FloatingFrame } from "@/components/landing/floating-frame";
import { HeroBackdrop } from "@/components/landing/hero-backdrop";

export const CATALOG_ARTWORK_SIZE = "aspect-[4/3] sm:aspect-[16/9]";

/**
 * The tilted field of live components from the landing page, in its floating card, for the
 * components page. Dark in both themes, as it was on the landing page; decorative, so it takes
 * no input and is left out of the page's Markdown.
 */
export function ComponentField() {
  return (
    // The lift sits outside the frame's `dark` scope, so it follows the page's theme: a soft
    // drop on a light page rather than the dark theme's deep black.
    <div className="not-prose my-8 w-full shadow-overlay-drop">
      <FloatingFrame className="dark w-full rounded-none bg-background text-start">
        <HeroBackdrop className="pointer-events-none" artworkClassName={CATALOG_ARTWORK_SIZE} />
      </FloatingFrame>
    </div>
  );
}
