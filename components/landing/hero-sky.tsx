"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type TouchEvent } from "react";
import { AsciiDemo, asciiHorizonEntry, CHARACTER_SETS } from "@/inspector/entries/ascii-horizon";
import { PixelDemo, pixelHorizonEntry } from "@/inspector/entries/pixel-horizon";
import { initialValues, type ControlValues } from "@/inspector/schema";
import { ASCII_CHARACTER_ICONS, ASCII_PALETTE_ICONS, PIXEL_PALETTE_ICONS } from "@/inspector/setting-icons";
import { NavIcon } from "@/components/site/nav-icons";
import { cn } from "@/registry/lib/cn";
import { prefersReducedMotion } from "@/registry/lib/reduced-motion";
import {
  ContextMenu,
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

export type Sky = "pixel" | "ascii";

const SKIES = { pixel: "Pixel Horizon", ascii: "ASCII Horizon" } as const;

type PixelValues = ControlValues<typeof pixelHorizonEntry.controls>;
type AsciiValues = ControlValues<typeof asciiHorizonEntry.controls>;

/**
 * The demos' settings, starting from the hero's own look: both skies sit low, under the copy.
 * The arch's tiles are finer than the demo's (smaller still on phones), and twinkle more and faster.
 */
const PIXEL_START: PixelValues = {
  ...initialValues(pixelHorizonEntry.controls),
  horizon: 0.6,
  radius: 1.2,
  thickness: 0.85,
  cellSize: 10,
  shimmer: 0.75,
  speed: 1.5,
};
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

/**
 * How far the arch's top keeps below the copy: room for the glow above the rim, so the last
 * line never sits on light. The glow grows with the arch, whose radius follows
 * `max(width, 1.3 × height)`; at a 1440px-wide window it reaches about 110px above the rim.
 * The arch drops no lower than `MAX_HORIZON` of the height, so a very short window still shows it.
 */
const clearance = (width: number, height: number, sky: Sky) =>
  Math.min(140, Math.max(48, 0.08 * Math.max(width, 1.3 * height))) + (width < PHONE_WIDTH ? PHONE_DROP[sky] : 0);
/** Phones lower each arch a little further below the tightened copy; the ASCII one less. */
const PHONE_WIDTH = 640;
const PHONE_DROP: Record<Sky, number> = { pixel: 48, ascii: 16 };
const MAX_HORIZON = 0.85;

/**
 * The lowest horizon that keeps the copy (`[data-hero-copy]`) above the arch, as a share of the
 * sky's height. Measured with offsets, so the entrance's transforms don't move it.
 */
function useCopyHorizon(root: HTMLElement | null) {
  const [horizon, setHorizon] = useState<Record<Sky, number>>({ pixel: 0, ascii: 0 });
  useEffect(() => {
    const copy = root?.querySelector<HTMLElement>("[data-hero-copy]");
    const last = copy?.lastElementChild;
    if (!root || !copy || !(last instanceof HTMLElement)) return;
    const measure = () => {
      // The copy's offset parent is the sky's root, which is positioned.
      const bottom = last.offsetParent === root ? last.offsetTop + last.offsetHeight : copy.offsetTop + copy.offsetHeight;
      const height = root.clientHeight;
      if (height <= 0) return;
      const at = (sky: Sky) => Math.min(MAX_HORIZON, (bottom + clearance(root.clientWidth, height, sky)) / height);
      setHorizon({ pixel: at("pixel"), ascii: at("ascii") });
    };
    const resize = new ResizeObserver(measure);
    resize.observe(root);
    resize.observe(copy);
    measure();
    return () => resize.disconnect();
  }, [root]);
  return horizon;
}

/** A sky's starting values with another of its palettes, when `palette` names one. */
function withPalette<Values extends PixelValues | AsciiValues>(start: Values, palette: string | false | undefined): Values {
  const options: readonly string[] =
    "cellSize" in start ? pixelHorizonEntry.controls.palette.options : asciiHorizonEntry.controls.palette.options;
  return palette && options.includes(palette) ? { ...start, palette } : start;
}

/** Each background's sidebar icon. */
const SKY_ICONS = {
  pixel: <NavIcon href="/docs/pixel-horizon" />,
  ascii: <NavIcon href="/docs/ascii-horizon" />,
} as const;

const title = (option: string) => option.charAt(0).toUpperCase() + option.slice(1);

/**
 * The landing hero's sky, with a context menu on open space to change it: the background, its
 * palette and ASCII Horizon's characters. Both skies stay mounted; the
 * one out of view is paused and hidden. Switching crossfades through a blur.
 */
export function HeroSky({
  className,
  children,
  initialSky = "pixel",
  initialPalette,
}: {
  className?: string;
  children: ReactNode;
  /** The sky shown first; the sharing-image page (`/og-preview`) picks it from its address. */
  initialSky?: Sky;
  /** That sky's palette, when it is one of its options. */
  initialPalette?: string;
}) {
  const [sky, setSky] = useState<Sky>(initialSky);
  const [incoming, setIncoming] = useState<Sky | null>(null);
  // Bumping a sky's mount count remounts it, which plays its intro from the start.
  const [mounts, setMounts] = useState<Record<Sky, number>>({ pixel: 0, ascii: 0 });
  const [pixel, setPixel] = useState<PixelValues>(() => withPalette(PIXEL_START, initialSky === "pixel" && initialPalette));
  const [ascii, setAscii] = useState<AsciiValues>(() => withPalette(ASCII_START, initialSky === "ascii" && initialPalette));
  // The menu portals into the hero's dark scope, so it keeps the hero's theme.
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);
  const layers = useRef<Partial<Record<Sky, HTMLDivElement | null>>>({});
  // A short window lowers the arch under the copy, rather than drawing it behind the text.
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const copyHorizon = useCopyHorizon(root);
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

  // Touch has no right click, and a long press competes with scrolling, so a tap on open space
  // opens the menu too: the tap is replayed as a `contextmenu` at the same point.
  const touchPress = useRef(false);
  // A tap that dismisses the menu ends in a click on the sky too; it shouldn't reopen it.
  const menuOpen = useRef(false);
  const openAtPress = useRef(false);
  // Nor does a tap that clears a text selection.
  const selectionAtPress = useRef(false);
  const openOnTap = (event: MouseEvent<HTMLElement>) => {
    if (!touchPress.current || openAtPress.current || selectionAtPress.current) return;
    if ((event.target as Element).closest(BROWSER_MENU)) return;
    event.currentTarget.dispatchEvent(
      new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY }),
    );
  };

  // A touch held on the copy selects text; the trigger's long press would open the menu instead.
  const keepTextSelection = (event: TouchEvent) => {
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
          if (node?.parentElement) setRoot(node.parentElement);
        }}
        aria-hidden
        className={cn("pointer-events-none absolute inset-0", revealing ? "-z-[5]" : "-z-10")}
        style={shown || revealing ? undefined : { opacity: 0 }}
      >
        {/* Live while shown or arriving, so the arriving sky's intro runs; the other is paused. */}
        {name === "pixel" ? (
          <PixelDemo
            key={mounts.pixel}
            {...pixel}
            horizon={Math.max(pixel.horizon, copyHorizon.pixel)}
            animate={(shown || revealing) && pixel.animate}
            hover={shown && pixel.hover}
            className="size-full"
          />
        ) : (
          <AsciiDemo
            key={mounts.ascii}
            {...ascii}
            horizon={Math.max(ascii.horizon, copyHorizon.ascii)}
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
      <ContextMenu
        onOpenChange={(open) => {
          menuOpen.current = open;
        }}
      >
        <ContextMenuTrigger
          holdFeedback={false}
          onPointerDownCapture={(event) => {
            touchPress.current = event.pointerType === "touch";
            openAtPress.current = menuOpen.current;
            selectionAtPress.current = !(window.getSelection()?.isCollapsed ?? true);
          }}
          onClick={openOnTap}
          className={cn("relative isolate overflow-hidden", className)}
        >
          {layer("pixel")}
          {layer("ascii")}
          <div className="contents" onContextMenu={keepBrowserMenu} onTouchStart={keepTextSelection}>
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
        </ContextMenuContent>
      </ContextMenu>
      <div ref={setPortal} className="dark contents" />
    </>
  );
}
