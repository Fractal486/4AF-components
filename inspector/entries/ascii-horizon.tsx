"use client";

import { useSyncExternalStore, type ComponentProps } from "react";
import { AsciiHorizon, ASCII_HORIZON_CHARACTERS, type AsciiHorizonPalette } from "@/registry/ui/ascii-horizon/ascii-horizon";
import { bool, defineEntry, num, select, withIcons } from "../schema";
import { ASCII_CHARACTER_ICONS, ASCII_PALETTE_ICONS } from "../setting-icons";

// The arcs scale with the box, but characters are a fixed pixel size, so a phone-sized box
// looks zoomed in. Below the playground's 768px breakpoint the demo (and the landing sky) draws
// smaller characters.
const PHONE = "(max-width: 767px)";
const PHONE_SCALE = 0.75;

function subscribePhone(change: () => void) {
  const media = window.matchMedia(PHONE);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

export function AsciiDemo({ fontSize = 15, ...props }: ComponentProps<typeof AsciiHorizon>) {
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false);
  return <AsciiHorizon {...props} fontSize={phone ? fontSize * PHONE_SCALE : fontSize} />;
}

const PALETTES = ["ember", "phosphor", "ring", "ink"] as const satisfies readonly AsciiHorizonPalette[];

export const CHARACTER_SETS = {
  classic: ASCII_HORIZON_CHARACTERS,
  blocks: " ░▒▓█",
  binary: " .01",
} as const;

export const asciiHorizonEntry = defineEntry({
  slug: "ascii-horizon",
  name: "ASCII Horizon",
  controls: {
    palette: withIcons(select(PALETTES, "ember", "Palette"), ASCII_PALETTE_ICONS),
    characters: withIcons(select(["classic", "blocks", "binary"], "classic", "Characters"), ASCII_CHARACTER_ICONS),
    fontSize: num(15, { min: 8, max: 24, step: 1, label: "Character size (px)" }),
    glow: num(1, { min: 0, max: 2, step: 0.1, label: "Glow" }),
    rings: num(4, { min: 0, max: 6, step: 1, label: "Inner arcs" }),
    flicker: num(0.3, { min: 0, max: 1, step: 0.05, label: "Flicker" }),
    speed: num(1, { min: 0, max: 4, step: 0.25, label: "Speed" }),
    seed: num(0, { min: 0, max: 20, step: 1, label: "Seed" }),
    horizon: num(0.275, { min: 0, max: 0.8, step: 0.01, label: "Horizon" }),
    hover: bool(true, "Hover"),
    animate: bool(true, "Animate"),
  },
  render({ palette, characters, ...settings }) {
    // The ink palette starts from the page background, so its text follows the theme.
    const ink = palette === "ink" ? "text-foreground" : "text-white";
    return (
      <AsciiDemo
        {...settings}
        palette={palette}
        characters={CHARACTER_SETS[characters]}
        // The background fills the canvas, so a drag across it starts a measurement.
        data-measure-backdrop=""
        className="flex size-full flex-col items-center justify-end px-6 pb-[14%] text-center"
      >
        <p className={`text-xs font-medium uppercase tracking-[0.18em] opacity-60 ${ink}`}>ASCII Horizon</p>
        <p className={`mt-2 text-balance text-xl font-medium tracking-tight sm:text-3xl ${ink}`}>Written in light</p>
      </AsciiDemo>
    );
  },
});
