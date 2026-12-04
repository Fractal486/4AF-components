"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { NavGroup } from "@/lib/site-nav";
import { cn } from "@/registry/lib/cn";
import { SectionIcon } from "./nav-icons";

const FOCUS = "outline-none focus-visible:ring-[1.5px] focus-visible:ring-inset focus-visible:ring-ring/60";
/** The list still scrolls by touch and keyboard; it just draws no scrollbar. */
const SCROLLBAR = "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/** A smootherstep over 4rem, sampled at 8 stops so it has no visible kinks. */
const SMOOTHERSTEP = [0.016, 0.104, 0.275, 0.5, 0.725, 0.896, 0.984];
/**
 * Rows soften into the screen's bottom edge along that curve. It matches the list's pb-16, so
 * resting rows stay fully opaque. The top has no fade: the pinned headings sit there.
 */
const EDGE_FADE = [
  "linear-gradient(to bottom, black calc(100% - 4rem)",
  ...SMOOTHERSTEP.toReversed().map((alpha, step) => `rgb(0 0 0 / ${alpha}) calc(100% - ${(7 - step) / 2}rem)`),
  "transparent)",
].join(", ");

/**
 * Hides each section's rows as they slide under its pinned heading, which has no surface to
 * cover them: its body is masked from the heading's text baseline (4px above the heading's
 * bottom, its padding) to fully shown 12px lower. At rest the band falls in the gap above the
 * first row's text, so nothing changes until the list moves.
 */
function maskUnderHeadings(nav: HTMLElement) {
  const { top: navTop, bottom: navBottom } = nav.getBoundingClientRect();
  for (const body of nav.querySelectorAll<HTMLElement>("[data-menu-section-body]")) {
    const heading = body.previousElementSibling;
    const bodyBox = body.getBoundingClientRect();
    if (!heading || bodyBox.bottom < navTop || bodyBox.top > navBottom) continue;
    const under = heading.getBoundingClientRect().bottom - bodyBox.top;
    body.style.maskImage = `linear-gradient(to bottom, transparent ${under - 4}px, black ${under + 8}px)`;
  }
  hideDotUnderHeadings(nav);
}

/**
 * The dot sits outside the sections, so it hides outright while it is under a pinned heading.
 * Checked on scroll, and on every frame of a flight, so a dot hidden there shows again as soon
 * as it flies clear.
 */
function hideDotUnderHeadings(nav: HTMLElement) {
  const dot = nav.querySelector<HTMLElement>("[data-menu-dot]");
  if (!dot) return;
  const navTop = nav.getBoundingClientRect().top;
  const pinned = Array.from(nav.querySelectorAll("h2"), (heading) => heading.getBoundingClientRect())
    .filter((box) => box.top <= navTop + 1)
    .reduce((bottom, box) => Math.max(bottom, box.bottom), -Infinity);
  // An attribute, not opacity: the entrance fades opacity, which would ease the dot back in.
  dot.toggleAttribute("data-under-heading", nav.scrollTop > 0 && dot.getBoundingClientRect().top < pinned);
}

/**
 * Each section takes a hue, in turn, as `--hue`: muted enough to sit in the grey interface.
 * Its heading's icon wears it (the icons' 30% fills soften it further), and so do the dot and
 * the colour sweep when the current page is one of its rows.
 */
const SECTION_HUES = [
  "[--hue:var(--color-blue-600)] dark:[--hue:var(--color-blue-400)]",
  "[--hue:var(--color-rose-600)] dark:[--hue:var(--color-rose-400)]",
  "[--hue:var(--color-amber-600)] dark:[--hue:var(--color-amber-400)]",
  "[--hue:var(--color-violet-600)] dark:[--hue:var(--color-violet-400)]",
  "[--hue:var(--color-emerald-600)] dark:[--hue:var(--color-emerald-400)]",
  "[--hue:var(--color-cyan-600)] dark:[--hue:var(--color-cyan-400)]",
  "[--hue:var(--color-orange-600)] dark:[--hue:var(--color-orange-400)]",
];

type Point = { x: number; y: number };

/**
 * Where the dot rests for a row: just left of where its label slides to. Layout offsets, not
 * boxes, so a row still drifting in from the menu's entrance measures where it will settle.
 */
function anchor(link: HTMLElement): Point {
  const padding = Number.parseFloat(getComputedStyle(link).paddingLeft) || 0;
  return { x: link.offsetLeft + padding + 3, y: link.offsetTop + link.offsetHeight / 2 };
}

/** The dot's position right now, mid-flight included, in the list's scrolling coordinates. */
function dotPosition(nav: HTMLElement, dot: HTMLElement): Point {
  const list = nav.getBoundingClientRect();
  const box = dot.getBoundingClientRect();
  return {
    x: box.left - list.left + nav.scrollLeft + box.width / 2,
    y: box.top - list.top + nav.scrollTop + box.height / 2,
  };
}

const at = ({ x, y }: Point) => `translate(${x}px, ${y}px)`;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** How far ahead of the dot's landing the label starts sliding out of its way. */
const LABEL_LEAD_MS = 220;
/** How long the menu holds after the dot lands, so the sweep starts before it fades. */
const CLOSE_AFTER_LANDING_MS = 250;

/**
 * The navigation in the phone menu: 12px text over the blurred
 * page, no row surfaces. Section headings pin to the top as their section scrolls; each leads
 * with the section's own icon in its hue, and the pages under it are plain text. Rows are only
 * as wide as their label, so a tap beside one lands on the menu and closes it. Every heading
 * and row carries `data-reveal` for the menu's staggered entrance.
 *
 * The current page carries a dot in its section's hue, its label nudged right to make room.
 * Tapping another page flies the dot there on a curve through the left margin, sweeps colour
 * across the new label as it lands, and only then closes the menu (`onNavigate`); the page
 * itself loads underneath straight away. Reduced motion lands and closes at once.
 */
export function MenuNav({
  nav,
  onNavigate,
  className,
}: {
  nav: NavGroup[];
  onNavigate?: () => void;
  className?: string;
}) {
  const pathname = usePathname();
  const scrollRef = useRef<HTMLElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const flight = useRef<Animation | null>(null);
  const followFrame = useRef(0);
  const timers = useRef<number[]>([]);
  // The row that wears the current-page look. It leads the address while the dot is flying.
  const [active, setActive] = useState<string | null>(pathname);
  const [landed, setLanded] = useState<string | null>(null);

  // The menu mounts afresh each time it opens. A long list puts the current page below the
  // fold, so open on it; then park the dot on it. Before paint, and before the menu numbers
  // its visible rows for the entrance.
  useLayoutEffect(() => {
    const nav = scrollRef.current;
    const dot = dotRef.current;
    if (!nav) return;
    const current = nav.querySelector<HTMLElement>("[aria-current=page]");
    current?.scrollIntoView?.({ block: "center" });
    if (dot && current) {
      dot.style.transform = at(anchor(current));
      dot.style.background = getComputedStyle(current).getPropertyValue("--hue");
      dot.style.visibility = "visible";
    }
    maskUnderHeadings(nav);

    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => maskUnderHeadings(nav));
    };
    nav.addEventListener("scroll", onScroll, { passive: true });
    const pending = timers.current;
    return () => {
      cancelAnimationFrame(frame);
      nav.removeEventListener("scroll", onScroll);
      pending.forEach(clearTimeout);
      flight.current?.cancel();
      cancelAnimationFrame(followFrame.current);
    };
    // Once per opening: the address changes mid-flight, and must not scroll the list then.
  }, []);

  const select = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    // A new tab or window leaves this one, and its menu, as they are.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const nav = scrollRef.current;
    const dot = dotRef.current;
    if (href === active || !nav || !dot) return onNavigate?.();

    const link = event.currentTarget;
    const to = anchor(link);
    const color = getComputedStyle(link).getPropertyValue("--hue");
    const from = dot.style.visibility === "visible" ? dotPosition(nav, dot) : null;
    const fromColor = getComputedStyle(dot).backgroundColor;

    timers.current.forEach(clearTimeout);
    timers.current = [];
    flight.current?.cancel();
    setActive(null);
    setLanded(null);
    dot.style.transform = at(to);
    dot.style.background = color;
    dot.style.visibility = "visible";

    const land = () => {
      setActive(href);
      setLanded(href);
    };
    if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      land();
      return onNavigate?.();
    }

    // A cubic curve whose handles both sit out in the left margin, level with each end: the dot
    // leaves sideways, travels clear of the labels, and comes back in sideways. The margin is
    // the list's own padding, so the lane stays inside it rather than being clipped.
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const lane = Math.max(2, Math.min(from.x, to.x) - (14 + Math.min(10, distance * 0.05)));
    const c1 = { x: lane, y: from.y };
    const c2 = { x: lane, y: to.y };
    const duration = 240 + Math.min(200, distance * 0.35);
    const frames: Keyframe[] = [];
    for (let step = 0; step <= 32; step++) {
      const t = easeInOutCubic(step / 32);
      const u = 1 - t;
      const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      frames.push({
        transform: at({
          x: a * from.x + b * c1.x + c * c2.x + d * to.x,
          y: a * from.y + b * c1.y + c * c2.y + d * to.y,
        }),
        background: `color-mix(in oklch, ${fromColor}, ${color} ${Math.round(t * 100)}%)`,
      });
    }
    const animation = dot.animate(frames, { duration });
    flight.current = animation;
    const follow = () => {
      hideDotUnderHeadings(nav);
      if (flight.current === animation && animation.playState === "running") {
        followFrame.current = requestAnimationFrame(follow);
      }
    };
    cancelAnimationFrame(followFrame.current);
    follow();
    // The label makes room ahead of the dot: its 260ms slide starts early enough to be nearly
    // done when the dot touches down, so the dot never passes over the letters.
    timers.current.push(
      window.setTimeout(land, Math.max(0, duration - LABEL_LEAD_MS)),
      window.setTimeout(() => onNavigate?.(), duration + CLOSE_AFTER_LANDING_MS),
    );
  };

  return (
    <nav
      ref={scrollRef}
      aria-label="Site"
      data-menu-nav=""
      style={{ maskImage: EDGE_FADE }}
      // Below the menu's top row, so the pinned headings never meet its search button.
      className={cn("relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-16 text-xs", SCROLLBAR, className)}
    >
      <span ref={dotRef} aria-hidden data-menu-dot="" data-reveal="" />
      {/* The unlabelled lead group is the overview, which the brand already links to. */}
      {nav.filter((group) => group.label).map((group, index) => (
        <section
          key={group.label}
          aria-label={group.label}
          className={cn("flex flex-col items-start not-first-of-type:mt-5", SECTION_HUES[index % SECTION_HUES.length])}
        >
          <h2 data-reveal="" className="sticky top-0 z-10 flex items-center gap-1.5 py-1 font-normal text-(--menu-ink)">
            <SectionIcon section={group.label!} className="mb-px size-[13px] text-(--hue)" />
            {group.label}
          </h2>
          {/* Out over the list's left padding: the mask that hides rows under the pinned heading
              also crops to this box, and the rows drift in from that padding. */}
          <div data-menu-section-body="" className="mt-1 -ms-5 flex flex-col items-start self-stretch ps-5">
            {group.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={(event) => select(event, item.href)}
                data-reveal=""
                data-menu-active={active === item.href ? "" : undefined}
                data-menu-landed={landed === item.href ? "" : undefined}
                aria-current={pathname === item.href ? "page" : undefined}
                className={cn("-mx-1.5 rounded-[4px] px-1.5 py-1", FOCUS)}
              >
                <span data-menu-label="">{item.title}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </nav>
  );
}
