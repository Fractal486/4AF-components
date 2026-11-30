"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { Controls } from "@/inspector/controls";
import { MeasureOverlay } from "@/inspector/measure-overlay";
import {
  defineEntry,
  initialValues,
  type ControlSchema,
  type ControlValues,
  type Entry,
} from "@/inspector/schema";
import { AsciiLoader } from "@/registry/ui/ascii-loader/ascii-loader";
import { LoaderProvider } from "@/registry/lib/loader";
import { ClassicLoader } from "@/registry/ui/classic-loader/classic-loader";
import { Button } from "@/registry/ui/button/button";
import { cn } from "@/registry/lib/cn";
import type { ComponentDemoName } from "./demo-names";
import { NavIcon } from "@/components/site/nav-icons";

export type { ComponentDemoName } from "./demo-names";

const LOADER_DEMOS = new Set([
  "button", "action-button", "action-toggle", "copy-button", "delete-button",
  "alert", "badge", "dropdown-menu", "dropdown-menu-checkboxes", "dropdown-menu-toggles",
  "dropdown-menu-radio", "dropdown-menu-actions", "dropdown-menu-panels", "menubar", "context-menu", "command-palette", "selection-toolbar",
]);
// Sizing belongs to the demo shell.
const DEMO_WIDTHS: Partial<Record<ComponentDemoName, string>> = {
  input: "max-w-sm", textarea: "max-w-sm", field: "max-w-sm", slider: "max-w-sm", "slider-circle": "max-w-sm", "slider-knob": "max-w-sm", "scrub-slider": "max-w-sm",
  progress: "max-w-sm", skeleton: "max-w-sm", "skeleton-text": "max-w-sm", "skeleton-wrap": "max-w-sm",
  select: "max-w-56", "select-search": "max-w-56", "select-aligned": "max-w-56",
  "context-menu": "max-w-sm", empty: "max-w-md", collapsible: "max-w-md", tabs: "max-w-md",
  "scroll-area": "max-w-sm", separator: "max-w-xs", "selection-toolbar": "max-w-lg",
  table: "max-w-xl", "data-table": "max-w-xl",
  "table-of-contents": "max-w-2xl", "table-of-contents-lines": "max-w-2xl",
  sidebar: "max-w-full", "sidebar-layout": "max-w-full",
};
// Each loader's tab is its own sidebar icon.
const LOADER_CONTROLS = {
  loader: {
    kind: "select",
    options: ["ascii", "classic"],
    defaultValue: "classic",
    label: "Loader",
    icons: {
      ascii: <NavIcon href="/docs/ascii-loader" className="size-3.5" />,
      classic: <NavIcon href="/docs/classic-loader" className="size-3.5" />,
    },
  },
} as const;

/** The Loader setting's key among a demo's own; prefixed so it can't collide with one. */
const LOADER_KEY = "__loader";

type DemoName = ComponentDemoName;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEntry = Entry<any>;
type LoaderChoice = "ascii" | "classic";
type Values = ControlValues<ControlSchema>;

/** Demos already downloaded this session, so a page that has one renders it immediately. */
const loaded = new Map<DemoName, AnyEntry>();

function loadDemo(name: DemoName) {
  return demos[name]().then((entry) => {
    loaded.set(name, entry);
    return entry;
  });
}

let preloadScheduled = false;

/**
 * Downloads the remaining demos one at a time while the browser is idle, once the first
 * demo has rendered. Page switches stay instant because each page still needs only its own
 * demo up front; this just makes it likely that demo is already here when the page opens.
 */
function preloadRemainingDemos() {
  if (preloadScheduled) return;
  preloadScheduled = true;
  const whenIdle = (task: () => void) =>
    typeof window.requestIdleCallback === "function"
      ? window.requestIdleCallback(task, { timeout: 2000 })
      : globalThis.setTimeout(task, 200);
  const queue = (Object.keys(demos) as DemoName[]).filter((name) => !loaded.has(name));
  const next = () => {
    const name = queue.shift();
    if (!name) return;
    if (loaded.has(name)) return whenIdle(next);
    // A failed speculative download must not stop the queue or reject unobserved.
    void loadDemo(name).then(() => whenIdle(next), () => whenIdle(next));
  };
  whenIdle(next);
}

/**
 * One demo's download and settings. The playground draws the canvas and the settings in
 * different columns, so the state lives here and both read it. Key the caller by `name`: a
 * different demo starts from its own defaults.
 */
export interface ComponentDemoState {
  status: "loading" | "failed" | "ready";
  entry?: AnyEntry;
  values: Values;
  setValue: (key: string, value: unknown) => void;
  hasLoaderSetting: boolean;
  loader: LoaderChoice;
  setLoader: (loader: LoaderChoice) => void;
  /** Whether the demo is a one-shot entrance worth replaying from the toolbar. */
  replayable: boolean;
  /** Whether the demo fills the canvas edge to edge, with its replay control floating over it. */
  fullBleed: boolean;
  /** Bumped by `replay` to remount the demo. */
  replayKey: number;
  replay: () => void;
}

export function useComponentDemo(name: DemoName): ComponentDemoState {
  const [activeName, setActiveName] = useState(name);
  // Nothing is loaded on the server or during hydration, so both render the placeholder.
  const [entry, setEntry] = useState<AnyEntry | undefined>(() =>
    typeof window === "undefined" ? undefined : loaded.get(name),
  );
  const [failed, setFailed] = useState(false);
  const [values, setValues] = useState<Values>();
  const [loader, setLoader] = useState<LoaderChoice>("classic");
  const [replayKey, setReplayKey] = useState(0);

  // Reset the demo before committing the next render, while keeping the surrounding
  // canvas rail mounted so its chevron can transition and its buttons retain focus.
  if (activeName !== name) {
    setActiveName(name);
    setEntry(() => loaded.get(name));
    setFailed(false);
    setValues(undefined);
    setLoader("classic");
    setReplayKey(0);
  }

  useEffect(() => {
    // Already here: the initial state picked it up, so only the background queue remains.
    if (entry) {
      preloadRemainingDemos();
      return;
    }
    let active = true;
    void loadDemo(name).then(
      (next) => {
        if (!active) return;
        setEntry(() => next);
        preloadRemainingDemos();
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [name, entry]);

  // Demos load in the browser, so the screen can pick the starting settings without a
  // hydration mismatch: below the sidebar's 768px breakpoint, app-shell demos open on mobile.
  const defaults = (): Values => (entry ? initialValues(entry.controls, { mobile: isPhoneWidth() }) : {});

  return {
    status: entry ? "ready" : failed ? "failed" : "loading",
    entry,
    values: values ?? defaults(),
    setValue: (key, value) =>
      setValues((current) => ({ ...(current ?? defaults()), [key]: value as Values[string] })),
    hasLoaderSetting: LOADER_DEMOS.has(name),
    loader,
    setLoader,
    replayable: name === "scramble-text" || name === "blur-text" || FULL_BLEED_DEMOS.has(name),
    fullBleed: FULL_BLEED_DEMOS.has(name),
    replayKey,
    replay: () => setReplayKey((current) => current + 1),
  };
}

/** Backgrounds fill the whole canvas rather than sitting centred in it. */
const FULL_BLEED_DEMOS = new Set<DemoName>(["ascii-horizon", "halftone-horizon", "pixel-horizon"]);

function isPhoneWidth() {
  return typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches === true;
}

/**
 * The demo itself, centred in whatever box the caller gives it. Changing a setting remounts
 * the demo, so every state is seen from its entrance. Progress values and Breadcrumb's
 * collapse setting update in place so their transitions remain visible. Backgrounds update
 * every setting in place; their intros replay only from the Replay button.
 */
export function DemoCanvas({ demo }: { demo: ComponentDemoState }) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  if (demo.status === "failed") {
    return (
      <div className="grid h-full min-h-full place-items-center">
        <div className="flex flex-col items-center gap-3 p-6 text-center">
          <p role="alert" className="text-sm text-muted-foreground">This demo couldn’t load. Reload the page to try again.</p>
          <Button variant="outline" onClick={() => window.location.reload()}>Reload page</Button>
        </div>
      </div>
    );
  }
  if (!demo.entry) {
    return (
      <div className="grid h-full min-h-full place-items-center">
        <ClassicLoader label="Loading component demo" />
      </div>
    );
  }

  const { entry, values, loader, replayKey } = demo;
  const isAppShell = entry.slug === "sidebar" || entry.slug === "sidebar-layout";
  // App shells and full-bleed backgrounds stretch to the canvas instead of centring in it.
  const fills = isAppShell || demo.fullBleed;
  const demoWidth = demo.fullBleed ? "max-w-full" : DEMO_WIDTHS[entry.slug as ComponentDemoName];
  const remountSettings = entry.slug === "progress" || entry.slug === "progress-circle" ? { ...values, value: undefined }
    : entry.slug === "breadcrumb" ? { ...values, collapse: undefined, siblings: undefined }
    : demo.fullBleed ? {}
    : values;
  const settingsKey = JSON.stringify([
    remountSettings,
    loader,
  ]);

  return (
    <div
      ref={canvasRef}
      className={cn(
        // Safe centring: a demo taller than the canvas starts at the top and scrolls, rather
        // than overflowing above it where it can't be reached.
        "relative isolate flex min-h-full w-full min-w-0 items-center-safe justify-center-safe p-6",
        fills && "h-full items-stretch",
        isAppShell && "p-3",
        demo.fullBleed && "p-0",
      )}
    >
      <LoaderProvider loader={loader === "ascii" ? <AsciiLoader /> : undefined}>
        <div
          className={cn(
            "flex min-w-0 max-w-full flex-col items-center",
            demoWidth && "w-full",
            demoWidth,
            fills && "h-full min-h-0 items-stretch",
          )}
        >
          <div
            ref={contentRef}
            className={cn(
              "flex min-w-0 w-fit max-w-full items-center justify-center",
              demoWidth && "w-full",
              fills && "h-full min-h-0 items-stretch",
            )}
          >
            <Fragment key={`${entry.slug}-${settingsKey}-${replayKey}`}>{entry.render(values)}</Fragment>
          </div>
        </div>
      </LoaderProvider>
      {/* Dragging across the empty canvas x-rays the demo under the selection. */}
      <MeasureOverlay canvasRef={canvasRef} contentRef={contentRef} />
    </div>
  );
}

export function hasDemoSettings(demo: ComponentDemoState) {
  return demo.hasLoaderSetting || Object.keys(demo.entry?.controls ?? {}).length > 0;
}

/** The demo's settings rows; nothing until the demo has loaded. */
export function DemoSettings({ demo, idPrefix }: { demo: ComponentDemoState; idPrefix: string }) {
  if (!demo.entry) return null;
  // The shared Loader setting joins the demo's own, so it sorts with the other dropdowns.
  const schema: ControlSchema = demo.hasLoaderSetting
    ? { ...demo.entry.controls, [LOADER_KEY]: LOADER_CONTROLS.loader }
    : demo.entry.controls;
  const values = demo.hasLoaderSetting ? { ...demo.values, [LOADER_KEY]: demo.loader } : demo.values;

  return (
    <Controls
      idPrefix={idPrefix}
      schema={schema}
      values={values}
      onChange={(key, value) =>
        key === LOADER_KEY ? demo.setLoader(value as LoaderChoice) : demo.setValue(key as string, value)
      }
    />
  );
}

const demos: Record<DemoName, () => Promise<AnyEntry>> = {
  "ascii-loader": async () => defineEntry({
    slug: "ascii-loader",
    name: "ASCII Loader",
    controls: {},
    render: () => <AsciiLoader data-demo="ascii-loader" label="Loading" className="text-sm text-muted-foreground" />,
  }),
  "action-button": async () => (await import("@/inspector/entries/action-button")).actionButtonEntry,
  "action-toggle": async () => (await import("@/inspector/entries/action-toggle")).actionToggleEntry,
  alert: async () => (await import("@/inspector/entries/alert")).alertEntry,
  "alert-dialog": async () => (await import("@/inspector/entries/alert-dialog")).alertDialogEntry,
  "number-animation": async () => (await import("@/inspector/entries/number-animation")).numberAnimationEntry,
  badge: async () => (await import("@/inspector/entries/badge")).badgeEntry,
  breadcrumb: async () => (await import("@/inspector/entries/breadcrumb")).breadcrumbEntry,
  button: async () => (await import("@/inspector/entries/button")).buttonEntry,
  "button-group": async () => (await import("@/inspector/entries/button-group")).buttonGroupEntry,
  checkbox: async () => (await import("@/inspector/entries/checkbox")).checkboxEntry,
  "checkbox-group": async () => (await import("@/inspector/entries/checkbox")).checkboxGroupEntry,
  "checkbox-nested": async () => (await import("@/inspector/entries/checkbox")).checkboxNestedEntry,
  collapsible: async () => (await import("@/inspector/entries/collapsible")).collapsibleEntry,
  "command-palette": async () => (await import("@/inspector/entries/command-palette")).commandPaletteEntry,
  "context-menu": async () => (await import("@/inspector/entries/context-menu")).contextMenuEntry,
  "copy-button": async () => (await import("@/inspector/entries/copy-button")).copyButtonEntry,
  "date-picker": async () => (await import("@/inspector/entries/date-picker")).datePickerEntry,
  "delete-button": async () => (await import("@/inspector/entries/delete-button")).deleteButtonEntry,
  dialog: async () => (await import("@/inspector/entries/dialog")).dialogEntry,
  "dropdown-menu": async () => (await import("@/inspector/entries/dropdown-menu")).dropdownMenuEntry,
  "dropdown-menu-checkboxes": async () => (await import("@/inspector/entries/dropdown-menu")).dropdownMenuCheckboxesEntry,
  "dropdown-menu-toggles": async () => (await import("@/inspector/entries/dropdown-menu")).dropdownMenuTogglesEntry,
  "dropdown-menu-radio": async () => (await import("@/inspector/entries/dropdown-menu")).dropdownMenuRadioEntry,
  "dropdown-menu-actions": async () => (await import("@/inspector/entries/dropdown-menu")).dropdownMenuActionsEntry,
  "dropdown-menu-panels": async () => (await import("@/inspector/entries/dropdown-menu")).dropdownMenuPanelsEntry,
  empty: async () => (await import("@/inspector/entries/empty")).emptyEntry,
  field: async () => (await import("@/inspector/entries/field")).fieldEntry,
  "halftone-horizon": async () => (await import("@/inspector/entries/halftone-horizon")).halftoneHorizonEntry,
  "ascii-horizon": async () => (await import("@/inspector/entries/ascii-horizon")).asciiHorizonEntry,
  "pixel-horizon": async () => (await import("@/inspector/entries/pixel-horizon")).pixelHorizonEntry,
  "hover-card": async () => (await import("@/inspector/entries/hover-card")).hoverCardEntry,
  lightbox: async () => (await import("@/inspector/entries/lightbox")).lightboxEntry,
  input: async () => (await import("@/inspector/entries/input")).inputEntry,
  kbd: async () => (await import("@/inspector/entries/kbd")).kbdEntry,
  menubar: async () => (await import("@/inspector/entries/menubar")).menubarEntry,
  "matrix-loader": async () => (await import("@/inspector/entries/matrix-loader")).matrixLoaderEntry,
  "classic-loader": async () => (await import("@/inspector/entries/classic-loader")).classicLoaderEntry,
  morph: async () => (await import("@/inspector/entries/morph")).morphEntry,
  popover: async () => (await import("@/inspector/entries/popover")).popoverEntry,
  progress: async () => (await import("@/inspector/entries/progress")).progressEntry,
  "progress-circle": async () => (await import("@/inspector/entries/progress")).progressCircleEntry,
  radio: async () => (await import("@/inspector/entries/radio")).radioEntry,
  select: async () => (await import("@/inspector/entries/select")).selectEntry,
  "select-sort": async () => (await import("@/inspector/entries/select-sort")).selectSortEntry,
  "select-filter": async () => (await import("@/inspector/entries/select-sort")).selectFilterEntry,
  "select-aligned": async () => (await import("@/inspector/entries/select-aligned")).selectAlignedEntry,
  "select-search": async () => (await import("@/inspector/entries/select-search")).selectSearchEntry,
  "selection-toolbar": async () => (await import("@/inspector/entries/selection-toolbar")).selectionToolbarEntry,
  "scroll-area": async () => (await import("@/inspector/entries/scroll-area")).scrollAreaEntry,
  separator: async () => (await import("@/inspector/entries/separator")).separatorEntry,
  sheet: async () => (await import("@/inspector/entries/sheet")).sheetEntry,
  sidebar: async () => (await import("@/inspector/entries/sidebar")).sidebarEntry,
  "sidebar-layout": async () => (await import("@/inspector/entries/sidebar-layout")).sidebarLayoutEntry,
  skeleton: async () => (await import("@/inspector/entries/skeleton")).skeletonEntry,
  "skeleton-text": async () => (await import("@/inspector/entries/skeleton")).skeletonTextEntry,
  "skeleton-wrap": async () => (await import("@/inspector/entries/skeleton")).skeletonWrapEntry,
  "skeleton-inline": async () => (await import("@/inspector/entries/skeleton")).skeletonInlineEntry,
  slider: async () => (await import("@/inspector/entries/slider")).sliderEntry,
  "slider-circle": async () => (await import("@/inspector/entries/slider")).sliderCircleEntry,
  "slider-knob": async () => (await import("@/inspector/entries/slider")).sliderKnobEntry,
  "scrub-slider": async () => (await import("@/inspector/entries/scrub-slider")).scrubSliderEntry,
  switch: async () => (await import("@/inspector/entries/switch")).switchEntry,
  "data-table": async () => (await import("@/inspector/entries/data-table")).dataTableEntry,
  table: async () => (await import("@/inspector/entries/table")).tableEntry,
  "table-of-contents": async () => (await import("@/inspector/entries/table-of-contents")).tableOfContentsEntry,
  "table-of-contents-lines": async () => (await import("@/inspector/entries/table-of-contents-lines")).tableOfContentsLinesEntry,
  tabs: async () => (await import("@/inspector/entries/tabs")).tabsEntry,
  "scramble-text": async () => (await import("@/inspector/entries/scramble-text")).scrambleTextEntry,
  "blur-text": async () => (await import("@/inspector/entries/blur-text")).blurTextEntry,
  "text-shimmer": async () => (await import("@/inspector/entries/text-shimmer")).textShimmerEntry,
  textarea: async () => (await import("@/inspector/entries/textarea")).textareaEntry,
  toggle: async () => (await import("@/inspector/entries/toggle")).toggleEntry,
  tooltip: async () => (await import("@/inspector/entries/tooltip")).tooltipEntry,
};
