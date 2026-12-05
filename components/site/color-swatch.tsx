"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { writeToClipboard } from "@/registry/ui/copy-button/copy-button";
import { cn } from "@/registry/lib/cn";

/** How long the check holds after a copy, in ms. */
const HOLD = 1500;

/** Whether a resolved colour is light enough to need dark ink on top of it. */
function isLight(element: HTMLElement) {
  const color = getComputedStyle(element).backgroundColor;
  const oklch = /oklch\(\s*([\d.]+)(%?)/.exec(color);
  if (oklch) return Number(oklch[1]) / (oklch[2] ? 100 : 1) > 0.7;
  const rgb = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(color);
  if (!rgb) return false;
  const [r = 0, g = 0, b = 0] = rgb.slice(1).map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 160;
}

/**
 * A fixed colour chip for one theme's cell of the Design System colour table, so the light
 * column stays light in dark mode. Clicking it copies the colour value and draws a check.
 */
export function Swatch({ color }: { color: string }) {
  const [copied, setCopied] = useState(false);
  const [light, setLight] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      aria-label={`Copy ${color}`}
      title={color}
      data-copied={copied || undefined}
      onClick={async (event) => {
        const button = event.currentTarget;
        try {
          await writeToClipboard(color);
        } catch {
          return;
        }
        setLight(isLight(button));
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), HOLD);
      }}
      className="group/swatch mr-1.5 inline-grid size-3 translate-y-0.5 cursor-copy place-items-center rounded-[3px] shadow-border outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
      style={{ backgroundColor: color }}
    >
      <svg
        aria-hidden
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn(
          "size-3",
          light ? "text-black/80" : "text-white",
          // Out: a plain fade. The stroke resets only after the fade has finished, so the
          // check never visibly un-draws.
          "opacity-0 blur-[1px]",
          "transition-[opacity,filter] duration-(--duration-base) ease-out",
          // In: the stroke draws and the mark sharpens.
          "group-data-copied/swatch:opacity-100 group-data-copied/swatch:blur-none",
          "group-data-copied/swatch:duration-(--duration-fast)",
        )}
      >
        <path
          d="m3.25 6.25 1.75 1.75 3.75-4"
          pathLength={1}
          strokeDasharray="1"
          className={cn(
            "[stroke-dashoffset:1]",
            "transition-[stroke-dashoffset] delay-(--duration-base) duration-0",
            "group-data-copied/swatch:[stroke-dashoffset:0] group-data-copied/swatch:delay-0",
            "group-data-copied/swatch:duration-(--duration-slow) group-data-copied/swatch:ease-out",
          )}
        />
      </svg>
    </button>
  );
}

/** The exact value behind a colour's name, set back from the name itself. */
export function Dim({ children }: { children: ReactNode }) {
  return (
    <span className="text-muted-foreground [&_code]:text-muted-foreground">{children}</span>
  );
}
