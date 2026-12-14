"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { cn } from "@/registry/lib/cn";
import "./site-menu.css";

/** Blur radii from the right edge toward the links. Each mask overlaps its neighbours. */
const BLUR_BANDS = [9, 11, 16].map((radius, index, bands) => ({
  "--blur": `${radius}px`,
  "--band": `${index * 100 / bands.length}%`,
  "--band-width": `${100 / bands.length}%`,
}) as CSSProperties);

/** The first row's wait, then how much longer each visible row waits than the one above it. */
const STAGGER_START_MS = 60;
const STAGGER_MS = 12;
const STAGGER_MAX = 18;

/**
 * Numbers the visible parts top-down as the menu opens, for the staggered entrance; parts
 * below the fold take no delay, so none waits on rows nobody sees. The current page's dot
 * takes no turn of its own: it arrives with its row.
 */
function numberReveals(popup: HTMLElement | null) {
  if (!popup) return;
  let index = 0;
  for (const part of popup.querySelectorAll<HTMLElement>("[data-reveal]:not([data-menu-dot])")) {
    const { top, bottom } = part.getBoundingClientRect();
    const visible = bottom > 0 && top < window.innerHeight;
    part.style.setProperty("--reveal-delay", `${visible ? STAGGER_START_MS + Math.min(index++, STAGGER_MAX) * STAGGER_MS : 0}ms`);
  }
  const dot = popup.querySelector<HTMLElement>("[data-menu-dot]");
  const row = popup.querySelector<HTMLElement>("[data-menu-active]");
  if (dot && row) dot.style.setProperty("--reveal-delay", row.style.getPropertyValue("--reveal-delay"));
}

/**
 * The site's phone menu: full screen, with no panel of its own.
 * The page behind blurs and takes the background's tint, both strongest on the left, and the
 * parts drift in over it.
 * Tapping anywhere but a link or button closes it, as do Escape and every link.
 * `overlay` takes the dark tokens, for the landing hero's sky.
 */
export function SiteMenu({
  children,
  onDismiss,
  overlay = false,
}: {
  children: ReactNode;
  onDismiss: () => void;
  overlay?: boolean;
}) {
  const dismissOnEmpty = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target as Element).closest("a, button")) onDismiss();
  };

  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop data-site-menu-backdrop="" className={cn("fixed inset-0 z-40", overlay && "dark")}>
        {BLUR_BANDS.map((style, band) => (
          <div key={band} aria-hidden data-site-menu-blur="" style={style} />
        ))}
        <div aria-hidden data-site-menu-tint="" />
      </BaseDialog.Backdrop>
      <BaseDialog.Popup
        ref={numberReveals}
        data-site-menu=""
        onClick={dismissOnEmpty}
        // Its exit (site-menu.css) is also what Base UI waits on to unmount.
        className={cn("fixed inset-0 z-50 flex flex-col text-foreground outline-none", overlay && "dark")}
      >
        {children}
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  );
}
