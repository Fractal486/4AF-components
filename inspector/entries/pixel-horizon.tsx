"use client";

import { useSyncExternalStore, type ComponentProps } from "react";
import { PixelHorizon, type PixelHorizonPalette } from "@/registry/ui/pixel-horizon/pixel-horizon";
import { bool, defineEntry, num, select, withIcons } from "../schema";
import { PIXEL_PALETTE_ICONS } from "../setting-icons";

// The arch scales with the box, but tiles are a fixed pixel size, so a phone-sized box looks
// zoomed in. Below the playground's 768px breakpoint the demo (and the landing sky) draws
// smaller tiles to match.
const PHONE = "(max-width: 767px)";
const PHONE_SCALE = 0.7;

function subscribePhone(change: () => void) {
  const media = window.matchMedia(PHONE);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

export function PixelDemo({ cellSize = 14, ...props }: ComponentProps<typeof PixelHorizon>) {
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false);
  return <PixelHorizon {...props} cellSize={phone ? cellSize * PHONE_SCALE : cellSize} />;
}

const PALETTES = ["indigo", "ember", "ring", "ink"] as const satisfies readonly PixelHorizonPalette[];

export const pixelHorizonEntry = defineEntry({
  slug: "pixel-horizon",
  name: "Pixel Horizon",
  controls: {
    palette: withIcons(select(PALETTES, "indigo", "Palette"), PIXEL_PALETTE_ICONS),
    cellSize: num(14, { min: 6, max: 40, step: 1, label: "Tile size (px)" }),
    gap: num(1, { min: 0, max: 6, step: 0.5, label: "Gap (px)" }),
    radius: num(1, { min: 0.5, max: 2, step: 0.05, label: "Radius" }),
    thickness: num(1, { min: 0.3, max: 2.5, step: 0.05, label: "Thickness" }),
    horizon: num(0.27, { min: 0, max: 0.8, step: 0.01, label: "Horizon" }),
    shimmer: num(0.5, { min: 0, max: 1, step: 0.05, label: "Shimmer" }),
    speed: num(1, { min: 0, max: 4, step: 0.25, label: "Speed" }),
    seed: num(0, { min: 0, max: 20, step: 1, label: "Seed" }),
    hover: bool(true, "Hover"),
    animate: bool(true, "Animate"),
  },
  render({ palette, ...settings }) {
    // The ink ramp starts from the page background, so its text follows the theme.
    const ink = palette === "ink" ? "text-foreground" : "text-white";
    return (
      <PixelDemo
        {...settings}
        palette={palette}
        // The background fills the canvas, so a drag across it starts a measurement.
        data-measure-backdrop=""
        className="flex size-full flex-col items-center justify-end px-6 pb-[16%] text-center"
      >
        <p className={`text-xs font-medium uppercase tracking-[0.18em] opacity-60 ${ink}`}>Pixel Horizon</p>
        <p className={`mt-2 text-balance text-xl font-medium tracking-tight sm:text-3xl ${ink}`}>Built from light</p>
      </PixelDemo>
    );
  },
});
