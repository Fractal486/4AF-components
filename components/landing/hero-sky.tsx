"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { asciiHorizonEntry, CHARACTER_SETS } from "@/inspector/entries/ascii-horizon";
import { pixelHorizonEntry } from "@/inspector/entries/pixel-horizon";
import { initialValues, type ControlValues } from "@/inspector/schema";
import {
  ASCII_CHARACTER_ICONS,
  ASCII_PALETTE_ICONS,
  FAINT,
  FILLED,
  Icon,
  PIXEL_PALETTE_ICONS,
  SOLID,
} from "@/inspector/setting-icons";
import { NavIcon } from "@/components/site/nav-icons";
import { cn } from "@/registry/lib/cn";
import { prefersReducedMotion } from "@/registry/lib/reduced-motion";
import { AsciiHorizon } from "@/registry/ui/ascii-horizon/ascii-horizon";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/registry/ui/context-menu/context-menu";
import { PixelHorizon } from "@/registry/ui/pixel-horizon/pixel-horizon";

type Sky = "pixel" | "ascii";

const SKIES = { pixel: "Pixel Horizon", ascii: "ASCII Horizon" } as const;

type PixelValues = ControlValues<typeof pixelHorizonEntry.controls>;
type AsciiValues = ControlValues<typeof asciiHorizonEntry.controls>;

/** The demos' settings, starting from the hero's own look: both skies sit low, under the copy. */
const PIXEL_START: PixelValues = { ...initialValues(pixelHorizonEntry.controls), horizon: 0.6, radius: 1.2, thickness: 0.85 };
const ASCII_START: AsciiValues = { ...initialValues(asciiHorizonEntry.controls), horizon: 0.6 };

/**
 * The crossfade between skies: the incoming one sharpens out of a blur as it fades in over the
 * outgoing one, which blurs and fades beneath it. Twice the slowest token, so reduced motion
 * still collapses it.
 */
const BLUR = "blur(16px)";
const CROSSFADE_TOKENS = 2;
const EASE = "cubic-bezier(0.65, 0, 0.35, 1)";

/** Right-clicks on these keep the browser's own menu: links, text, and controls. */
const BROWSER_MENU = "a, button, input, textarea, select, [contenteditable], h1, h2, p, img";

/** A computed CSS time (`450ms`, or `0.45s` as a registered token computes) in milliseconds. */
function milliseconds(time: string) {
  const value = parseFloat(time);
  if (!Number.isFinite(value)) return undefined;
  return time.trim().endsWith("ms") ? value : value * 1000;
}

/** Each background's sidebar icon. */
const SKY_ICONS = {
  pixel: <NavIcon href="/docs/pixel-horizon" />,
  ascii: <NavIcon href="/docs/ascii-horizon" />,
} as const;

/** Hover: a pointer with the light it gathers. Animate: a play mark trailing motion lines. */
const HOVER_ICON = (
  <Icon>
    <circle cx="6.5" cy="6.5" r="4.5" {...FILLED} strokeOpacity={0.4} />
    <path d="M7 7l6.5 2.5-2.75 1.25L9.5 13.5Z" {...SOLID} />
  </Icon>
);
const ANIMATE_ICON = (
  <Icon>
    <path d="M7 4.25v7.5L13 8Z" {...FILLED} />
    <path d="M2 5.5h2.5M1.5 8h3M2 10.5h2.5" {...FAINT} />
  </Icon>
);

const title = (option: string) => option.charAt(0).toUpperCase() + option.slice(1);

/**
 * The landing hero's sky, with a context menu on open space to change it: the background, its
 * palette, ASCII Horizon's characters, and hover and animation. Both skies stay mounted; the
 * one out of view is paused and hidden. Switching crossfades through a blur.
 */
export function HeroSky({ className, children }: { className?: string; children: ReactNode }) {
  const [sky, setSky] = useState<Sky>("pixel");
  const [incoming, setIncoming] = useState<Sky | null>(null);
  // Bumping a sky's mount count remounts it, which plays its intro from the start.
  const [mounts, setMounts] = useState<Record<Sky, number>>({ pixel: 0, ascii: 0 });
  const [pixel, setPixel] = useState<PixelValues>(PIXEL_START);
  const [ascii, setAscii] = useState<AsciiValues>(ASCII_START);
  // The menu portals into the hero's dark scope, so it keeps the hero's theme.
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);
  const layers = useRef<Partial<Record<Sky, HTMLDivElement | null>>>({});
  const crossfade = useRef<Animation[]>([]);

  // Once the new sky's styles have committed, they take over from the finished crossfade.
  // Cancelling any sooner would show the outgoing sky for a frame before it is hidden.
  useEffect(() => {
    for (const animation of crossfade.current) animation.cancel();
    crossfade.current = [];
  }, [sky]);

  const switchTo = (next: Sky) => {
    const into = layers.current[next];
    const from = layers.current[sky];
    if (next === sky || incoming) return;
    // The incoming sky plays its intro from the moment it is chosen.
    setMounts((previous) => ({ ...previous, [next]: previous[next] + 1 }));
    if (!into || !from || prefersReducedMotion()) {
      setSky(next);
      return;
    }

    const slower = milliseconds(getComputedStyle(into).getPropertyValue("--duration-slower")) ?? 450;
    const timing = { duration: slower * CROSSFADE_TOKENS, easing: EASE, fill: "forwards" } as const;
    setIncoming(next);
    const fadeIn = into.animate([{ opacity: 0, filter: BLUR }, { opacity: 1, filter: "blur(0px)" }], timing);
    const fadeOut = from.animate([{ opacity: 1, filter: "blur(0px)" }, { opacity: 0, filter: BLUR }], timing);
    crossfade.current = [fadeIn, fadeOut];
    fadeIn.finished
      .then(() => {
        setSky(next);
        setIncoming(null);
      })
      .catch(() => {});
  };

  // The browser's menu stays on the copy and controls; only open space opens the sky's menu.
  const keepBrowserMenu = (event: MouseEvent) => {
    if ((event.target as Element).closest(BROWSER_MENU)) event.stopPropagation();
  };

  const layer = (name: Sky) => {
    const shown = name === sky;
    const revealing = name === incoming;
    return (
      <div
        key={name}
        ref={(node) => {
          layers.current[name] = node;
        }}
        aria-hidden
        className={cn("pointer-events-none absolute inset-0", revealing ? "-z-[5]" : "-z-10")}
        style={shown || revealing ? undefined : { opacity: 0 }}
      >
        {/* Live while shown or arriving, so the arriving sky's intro runs; the other is paused. */}
        {name === "pixel" ? (
          <PixelHorizon
            key={mounts.pixel}
            {...pixel}
            animate={(shown || revealing) && pixel.animate}
            hover={shown && pixel.hover}
            className="size-full"
          />
        ) : (
          <AsciiHorizon
            key={mounts.ascii}
            {...ascii}
            characters={CHARACTER_SETS[ascii.characters]}
            animate={(shown || revealing) && ascii.animate}
            hover={shown && ascii.hover}
            className="size-full"
          />
        )}
      </div>
    );
  };

  // The menu follows the sky being switched to, so its settings are the ones arriving.
  const current = incoming ?? sky;
  const values = current === "pixel" ? pixel : ascii;
  const set = (key: string, value: unknown) =>
    current === "pixel"
      ? setPixel((previous) => ({ ...previous, [key]: value }))
      : setAscii((previous) => ({ ...previous, [key]: value }));
  const palettes: readonly string[] =
    current === "pixel" ? pixelHorizonEntry.controls.palette.options : asciiHorizonEntry.controls.palette.options;
  const paletteIcons: Readonly<Record<string, ReactNode>> = current === "pixel" ? PIXEL_PALETTE_ICONS : ASCII_PALETTE_ICONS;

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger holdFeedback={false} className={cn("relative isolate overflow-hidden", className)}>
          {layer("pixel")}
          {layer("ascii")}
          <div className="contents" onContextMenu={keepBrowserMenu}>
            {children}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent portalProps={portal ? { container: portal } : undefined} className="min-w-52">
          <ContextMenuRadioGroup value={current} onValueChange={(value) => switchTo(value as Sky)}>
            {(Object.keys(SKIES) as Sky[]).map((name) => (
              <ContextMenuRadioItem key={name} value={name}>
                {SKY_ICONS[name]}
                {SKIES[name]}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
          <ContextMenuSeparator />
          <ContextMenuLabel>Palette</ContextMenuLabel>
          <ContextMenuRadioGroup value={values.palette} onValueChange={(value) => set("palette", value)}>
            {palettes.map((palette) => (
              <ContextMenuRadioItem key={palette} value={palette}>
                {paletteIcons[palette]}
                {title(palette)}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
          {current === "ascii" && (
            <>
              <ContextMenuSeparator />
              <ContextMenuSub>
                <ContextMenuSubTrigger>
                  {ASCII_CHARACTER_ICONS[ascii.characters]}
                  Characters
                </ContextMenuSubTrigger>
                <ContextMenuSubContent>
                  <ContextMenuRadioGroup value={ascii.characters} onValueChange={(value) => set("characters", value)}>
                    {asciiHorizonEntry.controls.characters.options.map((option) => (
                      <ContextMenuRadioItem key={option} value={option}>
                        {ASCII_CHARACTER_ICONS[option]}
                        {title(option)}
                      </ContextMenuRadioItem>
                    ))}
                  </ContextMenuRadioGroup>
                </ContextMenuSubContent>
              </ContextMenuSub>
            </>
          )}
          <ContextMenuSeparator />
          <ContextMenuCheckboxItem
            icon={HOVER_ICON}
            checked={values.hover}
            onCheckedChange={(checked) => set("hover", checked)}
          >
            Hover
          </ContextMenuCheckboxItem>
          <ContextMenuCheckboxItem
            icon={ANIMATE_ICON}
            checked={values.animate}
            onCheckedChange={(checked) => set("animate", checked)}
          >
            Animate
          </ContextMenuCheckboxItem>
        </ContextMenuContent>
      </ContextMenu>
      <div ref={setPortal} className="dark contents" />
    </>
  );
}
