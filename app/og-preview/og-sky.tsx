"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { HeroSky, type Sky } from "@/components/landing/hero-sky";

/**
 * The hero's sky, starting on the one the address names: `?sky=ascii&palette=ring` records the
 * ASCII arch in its ring palette. Without them it is the landing's own Pixel Horizon.
 */
export function OgSky({ className, children }: { className?: string; children: ReactNode }) {
  const params = useSearchParams();
  const sky: Sky = params.get("sky") === "ascii" ? "ascii" : "pixel";
  return (
    <HeroSky className={className} initialSky={sky} initialPalette={params.get("palette") ?? undefined}>
      {children}
    </HeroSky>
  );
}
