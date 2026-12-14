"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, ChevronRight, Info, Link as LinkIcon, Maximize2, Minimize2, RotateCcw, Terminal } from "lucide-react";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import type { ComponentStats } from "@/lib/component-stats";
import { InlineLink } from "@/components/inline-link";
import { Popover, PopoverContent, PopoverTrigger } from "@/registry/ui/popover/popover";
import { DEMO_ICONS } from "@/components/site/demo-icons";
import { MobileToc } from "@/components/site/mobile-toc";
import { cn } from "@/registry/lib/cn";
import { Button } from "@/registry/ui/button/button";
import { CopyButton } from "@/registry/ui/copy-button/copy-button";
import { ScrollArea } from "@/registry/ui/scroll-area/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/registry/ui/select/select";
import { TableOfContents, type TocItem } from "@/registry/ui/table-of-contents/table-of-contents";
import { Tabs, TabsList, TabsTab } from "@/registry/ui/tabs/tabs";
import { Tooltip } from "@/registry/ui/tooltip/tooltip";
import {
  DemoCanvas,
  DemoSettings,
  hasDemoSettings,
  useComponentDemo,
} from "@/stories/component-demo";
import type { PlaygroundDemo } from "@/stories/demo-names";

/**
 * The empty hash and `#demo` open the preview. `#docs` opens the documentation, and any
 * other hash points to a heading inside it. A search result or shared link to a section opens
 * the docs at that section, and Back returns to the preview.
 */
const DOCS_HASH = "docs";
const hashListeners = new Set<() => void>();

function subscribeToHash(listener: () => void) {
  // Next navigates with `pushState`, which fires neither window event; the Navigation API
  // reports those entries too. It reports them synchronously, and Next pushes from inside an
  // insertion effect, where React forbids updates, so that notice waits for a microtask.
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  const onEntryChange = () => queueMicrotask(listener);
  hashListeners.add(listener);
  window.addEventListener("hashchange", listener);
  window.addEventListener("popstate", listener);
  navigation?.addEventListener("currententrychange", onEntryChange);
  return () => {
    hashListeners.delete(listener);
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("popstate", listener);
    navigation?.removeEventListener("currententrychange", onEntryChange);
  };
}

function setHash(hash: string) {
  const { pathname, search } = window.location;
  window.history.pushState(null, "", hash ? `#${hash}` : `${pathname}${search}`);
  for (const listener of hashListeners) listener();
}

function readFragment() {
  const raw = window.location.hash.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch {
    // An incomplete percent escape still goes through the ordinary unknown-heading fallback.
    return raw;
  }
}

/** The demo's box, listed first in the stacked layout's contents so the page can return to it. */
const DEMO_SECTION_ID = "demo";

// Space for each page's default settings while its entry downloads, so the phone layout
// doesn't shift when they arrive. Selects (and multiselects) are 30px, inline numbers 1.5rem,
// checkboxes (and ranges) 1.25rem, with gap-3 between rows. A test checks every entry
// against the demo's schema.
function settingsHeight(selects: number, numbers: number, checkboxes: number) {
  const gaps = selects + numbers + checkboxes - 1;
  return `calc(${selects * 30}px + ${numbers * 1.5 + checkboxes * 1.25 + gaps * 0.75}rem)`;
}

const INITIAL_SETTINGS_HEIGHT: Partial<Record<PlaygroundDemo["name"], string>> = {
  "action-button": settingsHeight(8, 0, 2),
  "action-toggle": settingsHeight(7, 0, 1),
  alert: settingsHeight(3, 0, 2),
  "alert-dialog": settingsHeight(1, 0, 3),
  "ascii-horizon": settingsHeight(2, 7, 2),
  "matrix-loader": settingsHeight(5, 0, 1),
  "classic-loader": settingsHeight(2, 1, 0),
  badge: settingsHeight(10, 0, 2),
  "number-animation": settingsHeight(2, 0, 0),
  breadcrumb: settingsHeight(3, 0, 1),
  button: settingsHeight(6, 0, 0),
  "button-group": settingsHeight(6, 0, 1),
  checkbox: settingsHeight(2, 0, 0),
  collapsible: settingsHeight(3, 0, 1),
  "command-palette": settingsHeight(2, 0, 2),
  "context-menu": settingsHeight(2, 0, 2),
  "copy-button": settingsHeight(5, 0, 3),
  "date-picker": settingsHeight(5, 0, 2),
  "delete-button": settingsHeight(6, 0, 0),
  dialog: settingsHeight(1, 0, 5),
  "dropdown-menu": settingsHeight(4, 0, 3),
  empty: settingsHeight(2, 0, 2),
  field: settingsHeight(4, 0, 3),
  "halftone-horizon": settingsHeight(2, 10, 2),
  "pixel-horizon": settingsHeight(1, 8, 2),
  "hover-card": settingsHeight(2, 0, 4),
  lightbox: settingsHeight(1, 0, 1),
  input: settingsHeight(6, 0, 4),
  kbd: settingsHeight(3, 0, 1),
  menubar: settingsHeight(5, 0, 1),
  morph: settingsHeight(2, 0, 1),
  popover: settingsHeight(2, 0, 3),
  progress: settingsHeight(3, 1, 3),
  radio: settingsHeight(2, 0, 0),
  select: settingsHeight(4, 0, 7),
  "select-aligned": settingsHeight(3, 0, 5),
  "select-search": settingsHeight(4, 0, 5),
  "selection-toolbar": settingsHeight(2, 0, 2),
  "scroll-area": settingsHeight(2, 0, 1),
  separator: settingsHeight(3, 0, 0),
  sheet: settingsHeight(2, 0, 1),
  sidebar: settingsHeight(4, 0, 4),
  "sidebar-layout": settingsHeight(5, 0, 3),
  slider: settingsHeight(4, 1, 6),
  "scrub-slider": settingsHeight(5, 0, 2),
  switch: settingsHeight(3, 0, 1),
  "data-table": settingsHeight(5, 0, 6),
  table: settingsHeight(4, 0, 5),
  "table-of-contents": settingsHeight(2, 0, 1),
  "table-of-contents-lines": settingsHeight(1, 0, 1),
  tabs: settingsHeight(4, 0, 3),
  "scramble-text": settingsHeight(0, 1, 0),
  "blur-text": settingsHeight(1, 0, 0),
  "text-shimmer": settingsHeight(2, 1, 0),
  textarea: settingsHeight(4, 0, 4),
  toggle: settingsHeight(4, 0, 0),
  tooltip: settingsHeight(3, 0, 2),
};

interface PageLink {
  title: string;
  href: string;
}

export interface ComponentPlaygroundProps {
  title: string;
  /** Drawn before the title: the page's sidebar icon. */
  icon?: ReactNode;
  description?: string;
  /** The page's own demo first; more are offered in the canvas rail. */
  demos: PlaygroundDemo[];
  previous?: PageLink;
  next?: PageLink;
  toc: TocItem[];
  installCommand: string;
  markdownUrl: string;
  /** Source size and the other components it installs, from the registry. */
  stats?: ComponentStats;
  drawing?: ReactNode;
  /** The rendered documentation. */
  children: ReactNode;
}

/**
 * A component page: the demo on a canvas, its title, install actions and settings in a panel
 * beside it, and the documentation one tab away. Below `lg` the three stack.
 */
export function ComponentPlayground({ demos, ...props }: ComponentPlaygroundProps) {
  const [demoName, setDemoName] = useState(demos[0]!.name);
  const [expanded, setExpanded] = useState(false);

  return (
    <PlaygroundFrame
      {...props}
      demos={demos}
      demoName={demoName}
      onDemoChange={setDemoName}
      expanded={expanded}
      onExpandedChange={setExpanded}
    />
  );
}

/**
 * Lines of source and the other components an install brings with it, behind an info icon.
 * A popover that also opens on hover: a hover card never opens from a tap, and this is the
 * only place the page shows these facts.
 * The card's left edge sits at `edgeRef`'s: the tabs from `lg`, the title row below it. It is
 * centred on the icon and then shifted there, so it still grows out of the icon.
 */
function ComponentInfo({
  title,
  stats,
  edgeRef,
}: {
  title: string;
  stats: ComponentStats;
  edgeRef: RefObject<HTMLElement | null>;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const alignOffset = ({ positioner }: { positioner: { width: number } }) => {
    const edge = edgeRef.current?.getBoundingClientRect().left;
    const icon = triggerRef.current?.getBoundingClientRect();
    return edge === undefined || icon === undefined ? 0 : edge - (icon.left + icon.width / 2) + positioner.width / 2;
  };
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={0}
        closeDelay={0}
        render={
          <button
            ref={triggerRef}
            type="button"
            aria-label={`${title} size and dependencies`}
            className="inline-flex size-4 shrink-0 cursor-default items-center justify-center rounded-full text-subtle-foreground/60 outline-none transition-[color] duration-(--duration-fast) hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        <Info className="size-3.5" aria-hidden />
      </PopoverTrigger>
      <PopoverContent side="bottom" align="center" sideOffset={14} positionerProps={{ alignOffset }} className="w-auto max-w-80 min-w-64 p-4">
        <dl
          data-slot="component-info"
          className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-sm text-pretty text-muted-foreground"
        >
          <dt className="text-subtle-foreground/60">LOC</dt>
          <dd className="tabular-nums">
            {stats.lines.toLocaleString("en-US")} <span className="text-subtle-foreground/60">in</span> {stats.files}{" "}
            {stats.files === 1 ? "file" : "files"}
          </dd>
          <dt className="text-subtle-foreground/60">Deps</dt>
          <dd>
            {stats.dependencies.length > 0
              ? stats.dependencies.map((dependency, index) => (
                <Fragment key={dependency.name}>
                  {index > 0 ? ", " : null}
                  <InlineLink
                    href={dependency.href}
                    className="text-muted-foreground transition-[color,text-decoration-color] hover:text-foreground"
                  >
                    {dependency.title}
                  </InlineLink>
                </Fragment>
              ))
              : "None"}
          </dd>
        </dl>
      </PopoverContent>
    </Popover>
  );
}

const DESKTOP = "(min-width: 1024px)";

function subscribeToDesktop(listener: () => void) {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** Start with the drawing in the stacked article. On desktop that article starts hidden. */
function useDesktop() {
  return useSyncExternalStore(subscribeToDesktop, () => window.matchMedia(DESKTOP).matches, () => false);
}

function PlaygroundFrame({
  title,
  icon,
  description,
  demos,
  demoName,
  onDemoChange,
  expanded,
  onExpandedChange,
  previous,
  next,
  toc,
  installCommand,
  markdownUrl,
  stats,
  drawing,
  children,
}: ComponentPlaygroundProps & {
  demoName: PlaygroundDemo["name"];
  onDemoChange: (name: PlaygroundDemo["name"]) => void;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
}) {
  const id = useSyncExternalStore(subscribeToHash, readFragment, () => "");
  const view = id && id !== DEMO_SECTION_ID ? "docs" : "preview";
  const demo = useComponentDemo(demoName);
  // From `lg` the docs scroll inside the frame, so the window never does; below it, the page.
  const docsRef = useRef<HTMLDivElement>(null);
  // The left edges the info card lines up with: the title row below `lg`, the tabs from it.
  const titleRowRef = useRef<HTMLDivElement>(null);
  const tabsRowRef = useRef<HTMLDivElement>(null);
  const desktop = useDesktop();
  const fullView = desktop && expanded && view === "preview";
  const hasVariants = demos.length > 1;

  // Opening the docs at a heading: the docs were hidden when the browser or router tried to
  // scroll, so scroll once they are shown.
  useEffect(() => {
    if (!id) return;
    const target = id === DOCS_HASH ? null : document.getElementById(id);
    if (target) target.scrollIntoView();
    else {
      docsRef.current?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    }
  }, [id]);

  return (
    <div data-view={view} data-expanded={fullView || undefined} className="lg:p-2">
      <div
        className={cn(
          "relative grid min-w-0 grid-cols-1 bg-background lg:grid-cols-[minmax(0,1fr)_21rem] lg:grid-rows-[auto_minmax(0,1fr)] lg:overflow-clip lg:rounded-xl lg:shadow-border",
          fullView
            ? "fixed inset-0 z-40 h-dvh lg:rounded-none lg:shadow-none"
            : "lg:h-[calc(100dvh-1rem)]",
        )}
      >
        {/* Below `lg` the page reads top to bottom, as one document: contents, title, the
            demo, its settings, the docs, then the neighbouring pages. The playground's grid and
            tabs only start at `lg`; until then the stage section dissolves (`contents`) so its
            parts can take their places in that order. */}
        <div className="contents lg:hidden">
          <MobileToc items={[{ id: DEMO_SECTION_ID, title: "Demo" }, ...toc]} />
        </div>

        <header className="flex flex-col gap-3 px-5 pt-7 pb-5 max-lg:order-1 sm:px-10 lg:col-start-2 lg:row-start-1 lg:border-l lg:px-5 lg:pt-5">
          <div ref={titleRowRef} className="flex items-center gap-2">
            <h1 className="flex items-center gap-2.5 text-xl font-semibold text-balance">
              {icon}
              {title}
            </h1>
            {stats ? (
              <div className="contents lg:hidden">
                <ComponentInfo title={title} stats={stats} edgeRef={titleRowRef} />
              </div>
            ) : null}
          </div>
          {description ? (
            <p className="text-sm text-pretty text-muted-foreground">{description}</p>
          ) : null}
          <div className="mt-1 flex gap-2">
            <CopyButton
              value={markdownUrl}
              icon={<LinkIcon />}
              variant="outline-ghost"
              size="sm"
              iconPosition="start"
              swapLabel={false}
              greenOnSuccess={false}
              className="min-w-0 cursor-default lg:grow"
            >
              Copy .md link
            </CopyButton>
            <CopyButton
              value={installCommand}
              icon={<Terminal />}
              variant="outline-ghost"
              size="sm"
              iconPosition="start"
              swapLabel={false}
              greenOnSuccess={false}
              className="min-w-0 cursor-default lg:grow"
            >
              Install command
            </CopyButton>
          </div>
        </header>

        <section
          aria-label={view === "preview" ? `${title} preview` : `${title} documentation`}
          className="relative flex min-h-0 min-w-0 flex-col max-lg:contents lg:col-start-1 lg:row-span-2 lg:row-start-1"
        >
          {/* A translucent bar, from `lg` only. In the docs it lies over the top of the docs
              scroll area, so the article passes under it. */}
          <div
            className={cn(
              "top-0 z-10 flex h-12 shrink-0 items-center justify-between gap-2 bg-background/75 px-3 backdrop-blur-md max-lg:hidden",
              view === "docs" && "lg:absolute lg:inset-x-0",
              // A background demo runs up under the bar instead, so the controls sit on its own
              // backdrop rather than on a band of page color.
              // The tabs' track (the gap between its outline and the selected tab) takes a
              // translucent tint, and the buttons' hover and open fills tint the backdrop
              // instead of covering it with opaque muted.
              view === "preview" && demo.fullBleed &&
                // The tabs' track takes the page background solid, as the tabs show on the other
                // playground pages, where the bar sits on the page.
                "bg-transparent backdrop-blur-none lg:absolute lg:inset-x-0 [&_[data-slot=tabs-list]]:bg-background [&_:is(button,a):not([role=tab]):hover]:bg-foreground/10 [&_:is(button,a):not([role=tab])[aria-expanded=true]]:bg-foreground/10",
            )}
          >
            <div ref={tabsRowRef} className="flex items-center gap-2.5">
              <Tabs
                variant="segment"
                appearance="outline"
                size="sm"
                value={view}
                onValueChange={(next) => {
                  if (next === "docs") setHash(DOCS_HASH);
                  else {
                    setHash("");
                    window.scrollTo({ top: 0 });
                  }
                }}
              >
                <TabsList aria-label="View">
                  <TabsTab value="preview">Preview</TabsTab>
                  <TabsTab value="docs">Docs</TabsTab>
                </TabsList>
              </Tabs>
              {stats ? <ComponentInfo title={title} stats={stats} edgeRef={tabsRowRef} /> : null}
            </div>
            <div className="flex items-center gap-1">
              {view === "preview" && demo.replayable ? (
                <Tooltip content="Replay animation" delay={0}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Replay ${title} animation`}
                    onClick={demo.replay}
                  >
                    <RotateCcw />
                  </Button>
                </Tooltip>
              ) : null}
              {previous ? <PageButton link={previous} direction="previous" /> : null}
              {next ? <PageButton link={next} direction="next" /> : null}
              {view === "preview" ? (
                <Tooltip content={fullView ? "Exit full view" : "Full view"} delay={0}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={fullView ? "Exit full view" : "Full view"}
                    aria-pressed={fullView}
                    className="max-lg:hidden"
                    onClick={() => onExpandedChange(!fullView)}
                  >
                    {fullView ? <Minimize2 /> : <Maximize2 />}
                  </Button>
                </Tooltip>
              ) : null}
            </div>
          </div>

          {/* Both axes: a wide demo scrolls sideways. `*:h-full` gives the scroll area's content
              box the viewport's height, so the canvas's own `min-h-full` can centre the demo and
              the app-shell demos' `h-full` can fill it; a taller demo overflows it and scrolls.
              Below `lg` it always shows, above the docs, boxed together with its settings, and
              with the replay control on the canvas since the toolbar is desktop-only. */}
          <div
            id={DEMO_SECTION_ID}
            className={cn(
              // Clears the 56px top bar when the contents scroll to it.
              "relative flex min-h-0 flex-col max-lg:scroll-mt-18 max-lg:order-2 max-lg:mx-5 max-lg:mb-4 max-lg:overflow-hidden max-lg:rounded-xl max-lg:shadow-border sm:max-lg:mx-10 lg:flex-1",
              view === "docs" && "lg:hidden",
            )}
          >
            {/* Both controls share demoName. CSS reserves the phone row before hydration. */}
            {hasVariants ? (
              <div className={cn("flex h-11 shrink-0 items-center justify-center lg:hidden", demo.replayable ? "px-12" : "px-2")}>
                <Select<PlaygroundDemo["name"]>
                  // Close the portalled list and release its scroll lock when the trigger hides.
                  key={desktop ? "desktop" : "mobile"}
                  value={demoName}
                  onValueChange={(next) => {
                    if (next !== null) onDemoChange(next);
                  }}
                >
                  <SelectTrigger aria-label="Variant" variant="plain" className="max-w-full">
                    <SelectValue render={<span />}>
                      {() => demos.find((option) => option.name === demoName)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent align="center">
                    {demos.map((option) => (
                      <SelectItem
                        key={option.name}
                        value={option.name}
                        icon={DEMO_ICONS[option.name]}
                        // A wide icon (Slider's thumbs on their rails) gets a slot twice as wide.
                        className="[&_span:has(>svg[data-wide-icon])]:w-7 [&_svg[data-wide-icon]]:w-7"
                      >
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <ScrollArea
              orientation="both"
              className="h-[24rem] lg:h-auto lg:flex-1"
              viewportClassName="*:h-full"
            >
              <div className="relative h-full min-h-full">
                {hasVariants && (
                  <div role="group" aria-label="Variants" className="absolute top-1/2 left-2 z-10 flex w-28 -translate-y-1/2 flex-col items-stretch max-lg:hidden">
                    <p className="mb-2.5 pr-2 text-2xs text-subtle-foreground">Variants</p>
                    <div className="relative flex flex-col items-stretch">
                      <span aria-hidden className="pointer-events-none absolute top-0 left-0 flex h-[30px] items-center text-foreground transition-[translate] duration-(--duration-slow) ease-out"
                        style={{ translate: `0 ${demos.findIndex((option) => option.name === demoName) * 100}%` }}>
                        <ChevronRight className="size-3" />
                      </span>
                      {demos.map((option) => (
                        <Button key={option.name} type="button" variant="plain" size="sm"
                          aria-pressed={demoName === option.name}
                          className="cursor-default justify-start pr-2 pl-4 text-muted-foreground duration-(--duration-slow) hover:text-foreground aria-pressed:text-foreground"
                          onClick={() => onDemoChange(option.name)}>
                          {option.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                <DemoCanvas demo={demo} />
              </div>
            </ScrollArea>
            {hasDemoSettings(demo) || hasVariants || (demo.status === "loading" && INITIAL_SETTINGS_HEIGHT[demoName]) ? (
              <div className="mx-auto w-full max-w-[400px] px-3 pt-2 pb-5 lg:hidden">
                <PlaygroundSettings
                  title={title}
                  demo={demo}
                  demoName={demoName}
                  idPrefix="playground-box"
                  loadingHeight={INITIAL_SETTINGS_HEIGHT[demoName]}
                />
              </div>
            ) : null}
            {/* Below `lg` the replay control sits on the canvas, since the toolbar is desktop-only. */}
            {demo.replayable ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Replay ${title} animation`}
                className={cn("absolute right-2 z-10 lg:hidden", hasVariants ? "top-[7px]" : "top-2")}
                onClick={demo.replay}
              >
                <RotateCcw />
              </Button>
            ) : null}
          </div>
          {/* From `lg` the docs scroll here, under the toolbar: the viewport starts 3rem down
              so the article opens below it, headings stop clear of it, and the scrollbar starts
              under it. Below `lg` nothing bounds the height, so the page scrolls instead.
              `relative` on the viewport makes it the containing block for the docs' absolutely
              positioned pieces (`sr-only` text among them), so they scroll with the article. */}
          <ScrollArea
            viewportRef={docsRef}
            className={cn(
              "max-lg:order-4 lg:flex-1 lg:[--scroll-area-inset-top:3rem]",
              view !== "docs" && "lg:hidden",
            )}
            viewportClassName="relative lg:pt-12 lg:[&_[id]]:scroll-mt-18"
          >
            <div className="prose mx-auto w-full max-w-[44rem] px-5 pt-6 pb-16 sm:px-10 lg:pt-0 lg:pb-24">
              {!desktop && drawing}
              {children}
            </div>
          </ScrollArea>
        </section>

        {/* The side panel's settings, from `lg`; below it they sit in the demo's box. */}
        <ScrollArea
          className={cn(
            "max-lg:hidden lg:col-start-2 lg:row-start-2 lg:border-l",
            view === "docs" && "lg:hidden",
          )}
          viewportClassName="px-5 pt-1 pb-10"
        >
          <PlaygroundSettings
            title={title}
            demo={demo}
            demoName={demoName}
            idPrefix="playground"
          />
          {demo.status === "ready" && !hasDemoSettings(demo) && !hasVariants ? (
            <p className="text-sm text-subtle-foreground">This demo has no settings.</p>
          ) : null}
        </ScrollArea>
        {desktop ? (
          <div className={cn(
            "flex min-h-0 min-w-0 flex-col overflow-y-auto border-l px-5 pt-1 pb-10 max-lg:hidden lg:col-start-2 lg:row-start-2",
            view !== "docs" && "hidden",
          )}>
            {drawing}
            {view === "docs" && toc.length > 0 ? (
              <>
                <p className="mb-3 text-2xs text-subtle-foreground">On this page</p>
                <TableOfContents
                  aria-label="On this page"
                  variant="single"
                  items={toc}
                  rootRef={docsRef}
                  className="min-h-24 flex-1"
                />
              </>
            ) : null}
          </div>
        ) : null}

        {previous || next ? (
          <nav aria-label="Pages" className="grid grid-cols-2 gap-3 border-t px-5 pt-6 pb-16 max-lg:order-5 sm:px-10 lg:hidden">
            {previous ? <PageCard link={previous} direction="previous" /> : <span />}
            {next ? <PageCard link={next} direction="next" /> : null}
          </nav>
        ) : null}
      </div>
    </div>
  );
}

/** Settings appear in the side panel on desktop and below the canvas on mobile. */
function PlaygroundSettings({
  title,
  demo,
  demoName,
  idPrefix,
  loadingHeight,
}: {
  title: string;
  demo: ReturnType<typeof useComponentDemo>;
  demoName: PlaygroundDemo["name"];
  idPrefix: string;
  loadingHeight?: string;
}) {
  return (
    <section
      aria-label={`${title} settings`}
      className="@container flex flex-col gap-3"
      style={demo.status === "loading" ? { height: loadingHeight } : undefined}
    >
      <DemoSettings demo={demo} idPrefix={`${idPrefix}-${demoName}`} />
    </section>
  );
}
/** The narrow layout's neighbouring-page link, at the foot of the page. */
function PageCard({ link, direction }: { link: PageLink; direction: "previous" | "next" }) {
  const previous = direction === "previous";
  return (
    <Link
      href={link.href}
      className={cn(
        "flex flex-col gap-1 rounded-lg p-3 outline-none transition-[background-color] duration-(--duration-fast) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
        !previous && "items-end text-right",
      )}
    >
      <span className="flex items-center gap-1 text-2xs text-subtle-foreground">
        {previous ? <ArrowLeft className="size-3" aria-hidden /> : null}
        {previous ? "Previous" : "Next"}
        {previous ? null : <ArrowRight className="size-3" aria-hidden />}
      </span>
      <span className="text-sm font-medium">{link.title}</span>
    </Link>
  );
}

function PageButton({ link, direction }: { link: PageLink; direction: "previous" | "next" }) {
  const label = `${direction === "previous" ? "Previous" : "Next"}: ${link.title}`;
  return (
    <Tooltip content={label} delay={0}>
      <Button asChild variant="ghost" size="icon-sm">
        <Link href={link.href} aria-label={label}>
          {direction === "previous" ? <ArrowLeft /> : <ArrowRight />}
        </Link>
      </Button>
    </Tooltip>
  );
}
