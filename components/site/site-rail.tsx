"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ChevronDown, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { ThemeSwitch } from "fumadocs-ui/layouts/shared/slots/theme-switch";
import type { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import type { NavGroup, NavItem } from "@/lib/site-nav";
import { LICENSE_HREF } from "@/lib/site";
import { Kbd } from "@/registry/ui/kbd/kbd";
import { cn } from "@/registry/lib/cn";
import { Button } from "@/registry/ui/button/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/registry/ui/collapsible/collapsible";
import { Sheet, SheetClose, SheetTitle, SheetTrigger } from "@/registry/ui/sheet/sheet";
import { MenuNav } from "./menu-nav";
import { SectionIcon, sectionHue } from "./nav-icons";
import { cosineFalloff } from "./falloff";
import { BlueprintCard, createBlueprintHandle, type BlueprintHandle } from "./blueprint-card";
import { GitHubMark } from "./github-mark";
import { SidebarIcon } from "./sidebar-icon";
import { ThemeToggle } from "./theme-toggle";
import { SiteMenu } from "./site-menu";
import "./rail-overlay.css";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** The rail still scrolls by wheel, touch and keyboard; it just draws no scrollbar. */
const SCROLLBAR =
  "[scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden";

function Brand({ onNavigate, iconOnly = false }: { onNavigate?: () => void; iconOnly?: boolean }) {
  return (
    <Link href="/" onClick={onNavigate} className={cn("inline-flex h-6 items-center gap-2.5 rounded-xs text-[15px] font-semibold tracking-[-0.01em]", iconOnly && "p-1", FOCUS)}>
      <Image
        src="/icon.png"
        alt=""
        width={822}
        height={724}
        unoptimized
        className="h-4 w-auto shrink-0 invert outline-none dark:invert-0"
      />
      <span className={iconOnly ? "sr-only" : undefined}>4AF Components</span>
    </Link>
  );
}

/**
 * `onOpen` runs first, so the menu can close before the search dialog takes focus. `compact`
 * is the same outlined button without the placeholder, sized to its icon and shortcut; `touch`
 * sizes it to its icon and the word instead, for phones, which have no keyboard to show.
 */
function SearchField({
  onOpen,
  compact = false,
  touch = false,
}: {
  onOpen?: () => void;
  compact?: boolean;
  touch?: boolean;
}) {
  const { setOpenSearch, hotKey } = useSearchContext();
  return (
    <Button
      type="button"
      variant="outline-ghost"
      size="sm"
      aria-label={compact && !touch ? "Search" : undefined}
      onClick={() => {
        onOpen?.();
        setOpenSearch(true);
      }}
      className={cn(
        "h-7 cursor-default px-2.5 text-subtle-foreground hover:text-muted-foreground",
        compact || touch ? "w-fit gap-2" : "w-full justify-start",
      )}
    >
      <Search className="size-3.5" aria-hidden />
      {compact && !touch ? null : "Search"}
      {touch ? null : (
        <Kbd className={compact ? undefined : "ms-auto"}>
          {hotKey.map((key, index) => <span key={index}>{key.display}</span>)}
        </Kbd>
      )}
    </Button>
  );
}

/**
 * The rail is one continuous ruler: every row draws a rule beside its label and two minor
 * ticks below it, and group headings stand in the rule column instead. The current page's rule is drawn at
 * full reach in the accent. A lens centres on the hovered (or keyboard-focused) row: rules
 * near it reach further and take the accent, falling off with distance, and labels ride out
 * on the ends of their rules.
 */
/**
 * How far each tick reaches, by its distance in ticks from the hovered rule: two rows on
 * either side (six ticks), then one minor tick past them. The nearest labelled rule (three
 * ticks away) reaches a third, so the hovered rule is 1.5× its length.
 */
const LENS_REACH = [1, 0.68, 0.47, 0.33, 0.23, 0.15, 0.09, 0.04];
/** How much further a rule reaches at the centre of the lens: a resting rule doubled. */
const REACH_PX = 24;
const RULE_PX = { item: 24, minor: 16 };
const LABEL_GAP_PX = 10;
/** A row is three tracks of the ruler: its rule, then two minor ticks. */
const TRACK_PX = 28 / 3;
/**
 * A heading takes a track more above and below its label, so the space around it keeps the
 * ruler's rhythm: a minor tick above, the label's own track (no rule), then three minors.
 */
const HEADING_TRACKS = 5;
const tracksOf = (row: Element) =>
  row.hasAttribute("data-rail-heading") ? HEADING_TRACKS : row.hasAttribute("data-rail-end") ? 1 : 3;
/**
 * The three ticks either side of a heading's label fade toward it, nearest first, so the
 * label sits in a soft break in the ruler rather than a hard one.
 */
const HEADING_FADE = [0.25, 0.5, 0.75];

// A heading and its scrolling ticks share their section's ruler values and entrance delay.
function rulerStyle(row: HTMLElement) {
  return row.hasAttribute("data-rail-heading") && row.parentElement ? row.parentElement.style : row.style;
}

/**
 * Writes the lens onto the rows as custom properties: `--lens-r{n}` is how far the rule
 * on the row's nth track reaches (0–1), `--lens-c{n}` how much accent it takes. Distance
 * is counted in ticks, so the minor ticks fall off along the same curve as the rules.
 */
function focusLens(nav: HTMLElement, hovered: Element | null) {
  const rows = Array.from(nav.querySelectorAll<HTMLElement>("[data-rail-row], [data-rail-end]")).filter(
    (row) => !row.closest('[data-slot="collapsible-panel"][data-closed]'),
  );
  const current = nav.querySelector("[aria-current=page]");
  // A heading has no rule to centre on, so hovering one lights its label and nothing else.
  const center =
    hovered && !hovered.hasAttribute("data-rail-heading")
      ? rows.indexOf(hovered as HTMLElement)
      : -1;
  // The lens stays inside the hovered row's section: rows across a heading are untouched.
  const section = rows[center]?.closest("[data-rail-group]");

  // Where each row's first track falls along the ruler, counted in tracks.
  const starts: number[] = [];
  rows.reduce((start, row) => (starts.push(start), start + tracksOf(row)), 0);
  const centerTrack = starts[center] ?? 0;

  rows.forEach((row, index) => {
    const lit = row === hovered;
    const isHeading = row.hasAttribute("data-rail-heading");
    const style = rulerStyle(row);
    const inSection = (candidate: Element | undefined) =>
      section !== undefined && candidate?.closest("[data-rail-group]") === section;
    for (let tick = 0; tick < tracksOf(row); tick++) {
      // A heading's first tick is the space above its label, and continues the ruler down
      // from the section before; the lens reaches it from that side only.
      const owner = isHeading && tick === 0 ? rows[index - 1] : row;
      const distance = inSection(owner)
        ? Math.abs((starts[index] ?? 0) + tick - centerTrack)
        : Infinity;
      const reach =
        tick === 0 && row === current ? 1 : (LENS_REACH[distance] ?? 0);
      const marked = tick === 0 && !isHeading && (lit || row === current);
      style.setProperty(`--lens-r${tick}`, String(reach));
      // The accent fades evenly, tick by tick, and more gently than the length, so the far
      // ticks, which barely lengthen, still read as part of the lens.
      const tint = Math.max(0, 1 - distance / LENS_REACH.length);
      style.setProperty(`--lens-c${tick}`, String(marked ? 1 : tint));
    }
    row.toggleAttribute("data-lit", lit);
  });

  // Fade the ticks around each heading's label: the space track above it and the previous
  // row's two minors, then the three minors below it.
  const fade = (row: HTMLElement, tick: number, opacity: number) =>
    rulerStyle(row).setProperty(`--lens-o${tick}`, String(opacity));
  for (const row of rows) for (let tick = 0; tick < tracksOf(row); tick++) fade(row, tick, 1);
  rows.forEach((row, index) => {
    if (!row.hasAttribute("data-rail-heading")) return;
    const [near, middle, far] = HEADING_FADE as [number, number, number];
    const previous = rows[index - 1];
    if (previous && !previous.hasAttribute("data-rail-heading")) {
      fade(previous, 1, far);
      fade(previous, 2, middle);
    }
    fade(row, 0, near);
    fade(row, 2, near);
    fade(row, 3, middle);
    fade(row, 4, far);
  });
  // The ruler's end fades the same way: the last row's two minors, then the closing tick.
  const end = rows.at(-1);
  if (end?.hasAttribute("data-rail-end")) {
    const [near, middle, far] = HEADING_FADE as [number, number, number];
    const previous = rows.at(-2);
    if (previous && !previous.hasAttribute("data-rail-heading")) {
      fade(previous, 1, far);
      fade(previous, 2, middle);
    }
    fade(end, 0, near);
  }
}

/**
 * A rule takes longer the further it is going: resting rules settle over the `slower`
 * token, and a rule growing to full reach takes half as long again. The duration is read at
 * the new reach, so a long rule draws out slowly and retracts at the base pace. Scaling
 * the token keeps reduced motion's collapse intact.
 */
const lensDuration = (tick: number) =>
  `calc(var(--duration-slower) * (1 + 0.5 * var(--lens-r${tick}, 0)))`;

function Rule({ tick, rest, color }: { tick: number; rest: number; color: string }) {
  return (
    <span
      className="h-px rounded-full transition-[clip-path,background-color,opacity] ease-out"
      style={{
        // Drawn at full length and revealed by `clip-path`, as in TableOfContentsLines:
        // scaling a hairline resamples it and it thickens mid-transition.
        width: rest + REACH_PX,
        clipPath: `inset(0 calc((1 - var(--lens-r${tick}, 0)) * ${REACH_PX}px) 0 0)`,
        transitionDuration: lensDuration(tick),
        opacity: `var(--lens-o${tick}, 1)`,
        backgroundColor: `color-mix(in oklab, var(--color-foreground) calc(var(--lens-c${tick}, 0) * 100%), ${color})`,
      }}
    />
  );
}

/**
 * An item label sits on its first track. A heading leaves its label track empty because
 * its sticky trigger is a sibling of the scrolling ruler.
 */
function RailRow({ rule, children }: { rule?: number; children?: ReactNode }) {
  const heading = rule === undefined;
  const tracks = heading ? HEADING_TRACKS : 3;
  const grid = { gridTemplateRows: `repeat(${tracks}, minmax(0, 1fr))` };
  const minor = (tick: number) => (
    <Rule key={tick} tick={tick} rest={RULE_PX.minor} color="var(--color-border)" />
  );
  if (heading) {
    return (
      <span aria-hidden data-rail-heading-ticks="" className="pointer-events-none grid items-center" style={{ ...grid, height: tracks * TRACK_PX }}>
        {minor(0)}
        <span />
        {minor(2)}
        {minor(3)}
        {minor(4)}
      </span>
    );
  }

  return (
    <span
      className="relative grid items-center"
      style={{ ...grid, height: tracks * TRACK_PX }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 start-0 grid items-center"
        style={grid}
      >
        <Rule tick={0} rest={rule} color="var(--color-border-strong)" />
        {minor(1)}
        {minor(2)}
      </span>
      <span
        className="row-start-1 min-w-0 truncate transition-[translate] ease-out"
        style={{
          paddingInlineStart: rule + LABEL_GAP_PX,
          translate: `calc(var(--lens-r0, 0) * ${REACH_PX}px) 0`,
          transitionDuration: lensDuration(0),
        }}
      >
        {children}
      </span>
    </span>
  );
}

function NavLink({
  item,
  pathname,
  blueprints,
}: {
  item: NavItem;
  pathname: string;
  blueprints: BlueprintHandle;
}) {
  const link = (
    <Link
      href={item.href}
      data-rail-row=""
      aria-current={pathname === item.href ? "page" : undefined}
      className={cn(
        "block cursor-default rounded-xs text-sm leading-none text-muted-foreground transition-[color] duration-(--duration-slow) ease-out",
        "aria-[current=page]:font-medium aria-[current=page]:text-foreground data-lit:text-foreground",
        FOCUS,
      )}
    >
      <RailRow rule={RULE_PX.item}><span data-rail-label="">{item.title}</span></RailRow>
    </Link>
  );

  return item.blueprint ? (
    <BaseTooltip.Trigger
      handle={blueprints}
      // The card finds the row under a still pointer by this, while the rail scrolls.
      id={`blueprint-${item.href.replaceAll("/", "-")}`}
      data-blueprint-trigger=""
      payload={item.blueprint}
      delay={0}
      closeDelay={0}
      render={link}
    />
  ) : (
    link
  );
}

function RailNav({
  nav,
  className,
}: {
  nav: NavGroup[];
  className?: string;
}) {
  const pathname = usePathname();
  const ref = useRef<HTMLElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  /** The row the pointer or keyboard is on; `null` leaves only the current page marked. */
  const lensTarget = useRef<Element | null>(null);
  const [blueprints] = useState(createBlueprintHandle);
  const blueprintUrls = useMemo(
    () => nav.flatMap((group) => group.items.flatMap((item) => item.blueprint ?? [])),
    [nav],
  );

  const aimLens = (row: Element | null) => {
    if (row === lensTarget.current) return;
    lensTarget.current = row;
    if (ref.current) focusLens(ref.current, row);
  };

  /** Where a mouse or pen last was over the rail; `null` once it leaves. */
  const pointer = useRef<{ x: number; y: number } | null>(null);

  /**
   * Hover doesn't update when the rail scrolls under a resting pointer: the browser fires no
   * pointer events until the pointer moves again, so the lens and the blueprint card would stay
   * on the row the scroll started from. On each scroll frame, find the row now under the pointer
   * and aim both at it. The card only follows when it's already open, and closes over a row
   * with no blueprint. Uses refs and the handle only, so the listener never goes stale.
   */
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    let frame = 0;
    const reaim = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const at = pointer.current;
        if (!at) return;
        const under = document.elementFromPoint(at.x, at.y);
        const row = under && list.contains(under) ? under.closest("[data-rail-row]") : null;
        if (row !== lensTarget.current) {
          lensTarget.current = row;
          focusLens(list, row);
        }
        if (!blueprints.isOpen) return;
        // Blueprint rows are the links that are tooltip triggers, which carry Base UI's id.
        if (row instanceof HTMLAnchorElement && row.id) blueprints.open(row.id);
        else blueprints.close();
      });
    };
    list.addEventListener("scroll", reaim, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      list.removeEventListener("scroll", reaim);
    };
  }, [blueprints]);

  useEffect(() => {
    if (ref.current) focusLens(ref.current, lensTarget.current);
  }, [nav, pathname]);

  /**
   * Collapsing a group near the bottom of a scrolled rail leaves the list shorter than its
   * scroll position, and the browser clamps that position on every frame of the height
   * animation — a main-thread correction that lands a frame behind, so the rows above judder
   * down. Instead, take the whole correction up front and hide it behind an equal
   * `translate`, then let the translate run out over the collapse's own duration and easing.
   * The rows glide down on the compositor and the list never needs clamping.
   */
  const keepAnchored = (label: string) => {
    const list = ref.current;
    const content = contentRef.current;
    const panel = content?.querySelector<HTMLElement>(
      `[data-group="${CSS.escape(label)}"] [data-slot="collapsible-panel"]`,
    );
    if (!list || !content || !panel) return;

    const room = list.scrollHeight - list.clientHeight - list.scrollTop;
    const deficit = panel.offsetHeight - room;
    if (deficit <= 0) return;

    const before = list.scrollTop;
    list.scrollTop = before - deficit;
    const moved = before - list.scrollTop;
    if (moved <= 0) return;

    content.style.transition = "none";
    content.style.translate = `0 ${-moved}px`;
    // Commit the offset before transitioning away from it.
    void content.offsetHeight;
    content.style.transition = "translate var(--duration-slower) var(--ease-out)";
    content.style.translate = "";
    const done = (event: TransitionEvent) => {
      if (event.target !== content || event.propertyName !== "translate") return;
      content.style.transition = "";
      content.removeEventListener("transitionend", done);
    };
    content.addEventListener("transitionend", done);
  };

  useEffect(() => {
    const list = ref.current;
    const viewport = viewportRef.current;
    if (!list || !viewport) return;

    const fadeFallback = CSS.supports("animation-range: exit-crossing") && CSS.supports("animation-timeline: view(block)")
      ? []
      : list.querySelectorAll<HTMLElement>("[data-rail-section-body]");
    const updateEdges = () => {
      // The pinned labels soften the rows beneath them only once the list has moved.
      list.toggleAttribute("data-rail-scrolled", list.scrollTop > 0);
      if (fadeFallback.length) {
        const top = list.getBoundingClientRect().top;
        for (const body of fadeFallback) {
          body.style.setProperty("--rail-viewport-top", `${top - body.getBoundingClientRect().top}px`);
        }
      }
    };
    const resize = new ResizeObserver(updateEdges);
    resize.observe(list);
    // Also catches content reflow when fonts load or navigation groups change.
    for (const group of contentRef.current?.children ?? []) resize.observe(group);
    list.addEventListener("scroll", updateEdges, { passive: true });
    updateEdges();
    return () => {
      resize.disconnect();
      list.removeEventListener("scroll", updateEdges);
    };
  }, [nav]);

  // Long lists put the current page below the fold; bring it into the rail's view. The first
  // load jumps there; a later navigation glides, unless reduced motion is on.
  const scrolledOnce = useRef(false);
  useEffect(() => {
    const glide = scrolledOnce.current && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    scrolledOnce.current = true;
    ref.current
      ?.querySelector("[aria-current=page]")
      ?.scrollIntoView({ block: "nearest", behavior: glide ? "smooth" : "auto" });
  }, [pathname]);

  return (
    <div ref={viewportRef} className="group/rail-nav relative min-h-0 flex-1">
      <nav
        ref={ref}
        aria-label="Site"
        className={cn(
          // `overflow-x-hidden`: a label riding out on its rule may pass into the
          // padding, and must not open a horizontal scrollbar when it does.
          "h-full overflow-y-auto overflow-x-hidden overscroll-contain scroll-py-40",
          SCROLLBAR,
          className,
        )}
        onPointerOver={(event) => {
          const row = (event.target as Element).closest("[data-rail-row]");
          if (row) aimLens(row);
        }}
        onPointerMove={(event) => {
          pointer.current = event.pointerType === "touch" ? null : { x: event.clientX, y: event.clientY };
        }}
        onPointerLeave={() => {
          pointer.current = null;
          aimLens(null);
        }}
        onFocus={(event) => {
          if (event.target.matches(":focus-visible")) {
            aimLens(event.target.closest("[data-rail-row]"));
          }
        }}
        onBlur={(event) => {
          const nav = event.currentTarget;
          if (!nav.contains(event.relatedTarget) && !nav.matches(":hover")) aimLens(null);
        }}
      >
        <div ref={contentRef} className="flex flex-col">
        {nav.filter((group) => group.label).map((group, index) => (
            <Collapsible
              key={group.label}
              defaultOpen
              data-group={group.label}
              data-rail-group=""
              className={cn("grid", sectionHue(index))}
              onOpenChange={(open) => {
                if (!open) keepAnchored(group.label!);
                // The rows the lens spans change; re-measure once the panel has updated.
                requestAnimationFrame(() => {
                  if (ref.current) focusLens(ref.current, lensTarget.current);
                });
              }}
            >
              <CollapsibleTrigger
                chevron={false}
                data-rail-row=""
                data-rail-heading=""
                className="sticky top-0 z-10 col-start-1 row-start-1 m-0 flex h-7 self-start cursor-default rounded-xs p-0 text-2xs leading-none font-normal text-subtle-foreground focus-visible:ring-offset-0 data-[panel-open]:text-subtle-foreground transition-[color] duration-(--duration-slow) ease-out data-lit:text-foreground data-lit:data-[panel-open]:text-foreground"
              >
                <span className="flex items-center gap-1">
                  <SectionIcon section={group.label!} className="me-0.5 mb-px size-[13px] text-(--hue)" />
                  {group.label}
                  <ChevronDown
                    aria-hidden
                    className="size-3 -rotate-90 [transition:rotate_var(--duration-base)_var(--ease-out),opacity_var(--duration-slow)_var(--ease-out)] group-data-[panel-open]/collapsible-trigger:rotate-0 group-data-[panel-open]/collapsible-trigger:opacity-0 group-data-[lit]/collapsible-trigger:opacity-50 group-data-[panel-open]/collapsible-trigger:group-data-[lit]/collapsible-trigger:opacity-50"
                  />
                </span>
              </CollapsibleTrigger>
              <div data-rail-section-body="" className="col-start-1 row-start-1 min-w-0">
                <RailRow />
                <CollapsibleContent
                  panelClassName="duration-(--duration-slower)"
                  className="flex flex-col pt-0 text-sm duration-(--duration-slower)"
                >
                  {group.items.map((item) => (
                    <NavLink key={item.href} item={item} pathname={pathname} blueprints={blueprints} />
                  ))}
                </CollapsibleContent>
                {/* Keep the ruler's closing tick visible when the final section collapses. */}
                {group === nav.at(-1) && (
                  <span
                    aria-hidden
                    data-rail-end=""
                    className="pointer-events-none grid items-center"
                    style={{ height: TRACK_PX }}
                  >
                    <Rule tick={0} rest={RULE_PX.minor} color="var(--color-border)" />
                  </span>
                )}
              </div>
            </Collapsible>
        ))}
        </div>
      </nav>
      <BlueprintCard handle={blueprints} urls={blueprintUrls} />
    </div>
  );
}


function RailFooter({ repository }: { repository: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon-sm">
          <a href={repository} target="_blank" rel="noopener noreferrer" aria-label="GitHub">
            <GitHubMark />
          </a>
        </Button>
        <Link
          href={LICENSE_HREF}
          className="rounded-xs text-2xs text-subtle-foreground outline-none transition-[color] duration-(--duration-fast) ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          MIT-0
        </Link>
      </div>
      <ThemeSwitch />
    </div>
  );
}

/**
 * Three lines that fold into an X: the outer two meet at the centre and turn a quarter each
 * way, the middle one draws in to nothing. Each is translated to the centre before it turns
 * (the transform list applies right to left), so both cross exactly there.
 */
function MenuIcon({ open }: { open: boolean }) {
  const line = "[transform-box:view-box] origin-center transition-[transform,opacity] duration-(--duration-base) ease-out";
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" aria-hidden>
      <path d="M2.5 4h11" className={cn(line, open && "[transform:rotate(45deg)_translateY(4px)]")} />
      <path d="M2.5 8h11" className={cn(line, open && "opacity-0 [transform:scaleX(0)]")} />
      <path d="M2.5 12h11" className={cn(line, open && "[transform:rotate(-45deg)_translateY(-4px)]")} />
    </svg>
  );
}

/** The blur: full under the rail, gone before the hero's text, which must stay sharp. */
const RAIL_BLUR_MASK = cosineFalloff((alpha) => `rgb(0 0 0 / ${alpha.toFixed(3)})`, 1, "15rem", "30rem");
/**
 * The dimming: strongest under the rail and easing off across the whole page. Spread that
 * wide it has no edge to see, even over the bright horizon, and dims the text only slightly.
 */
const RAIL_DIM = cosineFalloff(
  (alpha) => `color-mix(in oklab, var(--background) ${(alpha * 100).toFixed(1)}%, transparent)`,
  0.6,
  "12rem",
  "75vw",
);

/** The entrance stagger: the first gap between rows, and how much each later gap shrinks. */
const ENTER_GAP = 18;
const ENTER_QUICKEN = 0.97;

/**
 * The rail floating over the landing page's hero, at `lg`. Closed, it is only the menu button
 * and the brand; open, the search and navigation come in over a blurred backdrop.
 * The hero is dark in both themes, so the rail takes the dark theme's tokens.
 */
function OverlayRail({ nav }: { nav: NavGroup[] }) {
  const [open, setOpen] = useState(false);
  const { open: searchOpen } = useSearchContext();
  const panelId = useId();
  const railRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Number the parts top-down for the entrance's stagger, as they sit on screen when it opens:
  // every visible row steps in after the one above it. Rows scrolled out of the list, above
  // or below, take no turn of their own, so the stagger starts at the top of the visible rows
  // and never waits on rows nobody can see.
  // The gaps shrink as the rows go down, so the entrance quickens: 18ms after the first row,
  // each gap 3% shorter than the one before.
  const numberParts = () => {
    // Reduced motion collapses the durations; the delays go too, so everything arrives at once.
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    let next = 0;
    railRef.current
      ?.querySelectorAll<HTMLElement>("[data-rail-enter], [data-rail-row], [data-rail-end]")
      .forEach((part) => {
        const rect = part.getBoundingClientRect();
        const list = part.closest("nav")?.getBoundingClientRect();
        const shown = rect.bottom > (list?.top ?? 0) && rect.top < Math.min(list?.bottom ?? Infinity, window.innerHeight);
        const turn = next;
        if (shown) next++;
        const delay = still ? 0 : (ENTER_GAP * (1 - ENTER_QUICKEN ** turn)) / (1 - ENTER_QUICKEN);
        rulerStyle(part).setProperty("--enter-delay", `${delay.toFixed(1)}ms`);
      });
  };

  useEffect(() => {
    if (!open || searchOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !buttonRef.current?.getClientRects().length) return;
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current.focus();
      }
    };
    const onClick = (event: MouseEvent) => {
      const rail = railRef.current;
      if (rail && !event.composedPath().includes(rail)) setOpen(false);
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, searchOpen]);

  return (
    <aside
      ref={railRef}
      data-rail-overlay=""
      data-open={open ? "" : undefined}
      className="dark relative isolate flex h-full flex-col text-foreground max-lg:hidden"
    >
      {/* Blurs and dims the hero under the rail, each easing off on its own curve. */}
      <div
        aria-hidden
        data-rail-backdrop=""
        className="pointer-events-none absolute inset-y-0 start-0 -z-10 w-[30rem] backdrop-blur-md"
        style={{ maskImage: RAIL_BLUR_MASK }}
      />
      <div
        aria-hidden
        data-rail-backdrop=""
        className="pointer-events-none absolute inset-y-0 start-0 -z-10 w-screen"
        style={{ backgroundImage: RAIL_DIM }}
      />
      <div className="flex items-center gap-2 px-4 pt-4 pb-5 [&>*]:pointer-events-auto">
        <Button
          ref={buttonRef}
          variant="ghost"
          size="icon-sm"
          pressScale={false}
          aria-expanded={open}
          aria-controls={panelId}
          aria-keyshortcuts="Control+B"
          aria-label={open ? "Close navigation" : "Open navigation"}
          onClick={() => {
            if (!open) numberParts();
            setOpen((current) => !current);
          }}
          // Bare lines over the hero: the colour answers hover, no fill behind them.
          className="text-muted-foreground hover:bg-transparent hover:text-foreground aria-expanded:bg-transparent [&_svg]:size-5"
        >
          <MenuIcon open={open} />
        </Button>
        <div data-rail-enter="" inert={!open} className="me-auto">
          <SearchField compact onOpen={() => setOpen(false)} />
        </div>
        <Brand onNavigate={() => setOpen(false)} />
      </div>
      <div
        id={panelId}
        inert={!open}
        className={cn("flex min-h-0 w-[17rem] flex-1 flex-col", open && "pointer-events-auto")}
      >
        <RailNav nav={nav} className="px-6 pb-8" />
      </div>
    </aside>
  );
}

/**
 * The one sidebar of the site. At `lg` it is a full-height column; below it, a top bar: the
 * menu, then at the far end the rail's footer (GitHub and a theme toggle, except on the
 * landing) and the logo.
 * The menu opens the brand, search, and navigation over the page, which blurs behind them.
 */
export function SiteRail({
  nav,
  repository,
  overlay = false,
}: {
  nav: NavGroup[];
  repository: string;
  /** Float over the page, closed to a menu button and the brand (the landing page). */
  overlay?: boolean;
}) {
  const menuActions = useRef<BaseDialog.Root.Actions | null>(null);
  const closeMenu = () => menuActions.current?.close();

  return (
    <>
      {overlay ? <OverlayRail nav={nav} /> : (
      <aside className="flex h-full flex-col max-lg:hidden">
        <div className="flex flex-col gap-5 px-6 pt-5 pb-5">
          <Brand />
          <SearchField />
        </div>
        <RailNav
          nav={nav}
          className="px-6 pb-8"
        />
        <div className="px-6 py-4">
          <RailFooter repository={repository} />
        </div>
      </aside>
      )}

      {/* Over the landing hero the bar has no surface of its own: the sky runs up behind it,
          so it takes the hero's dark tokens. */}
      <div className={cn("flex h-14 items-center gap-2 px-3 lg:hidden", overlay && "dark text-foreground")}>
        <Sheet actionsRef={menuActions}>
          <SheetTrigger
            render={
              <Button
                // Over the landing's sky it is bare text: no fill on hover, only the colour.
                variant={overlay ? "plain" : "ghost"}
                size={overlay ? "sm" : "icon-sm"}
                aria-label={overlay ? undefined : "Open navigation"}
                aria-keyshortcuts="Control+B"
                // A popup trigger has no press scale, so it needs no standing layer; on one,
                // Chrome draws the icon a fraction of a pixel below the bar's centre.
                // Labelled, it keeps the icon where the icon-only button centres it: 7px in.
                className={cn("text-muted-foreground will-change-auto hover:text-foreground [&_svg]:size-4", overlay && "data-[icon-start]:ps-[7px]")}
              >
                {/* The landing has the bar to itself, so its button names what it opens. */}
                <SidebarIcon />
                {overlay ? "Menu" : null}
              </Button>
            }
          />
          <SiteMenu overlay={overlay} onDismiss={closeMenu}>
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            {/* The bar again, over the blur: the close button in the trigger's place, then the
                rail's search, both drifting in with the links. */}
            <div className="flex h-14 shrink-0 items-center gap-2 px-3">
              {/* Wrapped, so the entrance's transition doesn't replace the button's own. */}
              <div data-reveal="">
                <SheetClose
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Close navigation"
                      className="text-muted-foreground will-change-auto hover:bg-transparent hover:text-foreground [&_svg]:size-4"
                    >
                      <X aria-hidden />
                    </Button>
                  }
                />
              </div>
              <div data-reveal="">
                <SearchField touch onOpen={closeMenu} />
              </div>
            </div>
            <MenuNav nav={nav} onNavigate={closeMenu} />
          </SiteMenu>
        </Sheet>
        {/* A page's contents menu, portalled in by `MobileToc`; it also pushes the rest to the end. */}
        <div data-slot="site-header-toc" className="flex min-w-0 flex-1" />
        {/* The rail's footer, moved up into the bar's far end beside the logo. The landing
            leaves it out: its hero is dark in both themes, so the toggle would change nothing
            in view, and the hero has its own GitHub button. */}
        {overlay ? null : (
          <>
            <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground">
              <a href={repository} target="_blank" rel="noopener noreferrer" aria-label="GitHub">
                <GitHubMark />
              </a>
            </Button>
            <ThemeToggle />
            <span aria-hidden className="text-border">|</span>
          </>
        )}
        {/* With the footer gone, the landing has room for the name beside the logo. */}
        <Brand iconOnly={!overlay} />
      </div>
    </>
  );
}
