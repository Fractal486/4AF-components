import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import type { ControlSchema } from "@/inspector/schema";
import { DEMO_NAMES, playgroundDemos } from "@/stories/demo-names";
import { ComponentPlayground } from "./component-playground";

vi.mock("@/stories/component-demo", () => ({
  DemoCanvas: () => null,
  DemoSettings: () => null,
  hasDemoSettings: () => false,
  useComponentDemo: () => ({ status: "loading" }),
}));

function playground(slug = "button", title = "Button") {
  return (
    <ComponentPlayground
      title={title}
      demos={playgroundDemos(slug, title)}
      drawing={<span data-testid="drawing" />}
      toc={[{ id: "api", title: "API" }]}
      installCommand={`install ${slug}`}
      markdownUrl={`/docs/${slug}.md`}
    >
      <h2 id="api">API</h2>
    </ComponentPlayground>
  );
}

let desktop: boolean;
let media: MediaQueryList;
const scrollIntoView = vi.fn();

beforeEach(() => {
  desktop = true;
  media = new EventTarget() as MediaQueryList;
  Object.defineProperty(media, "matches", { get: () => desktop });
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    query === "(min-width: 1024px)" ? media : matchMedia(query),
  );
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollIntoView });
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  scrollIntoView.mockClear();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  Reflect.deleteProperty(HTMLElement.prototype, "scrollTo");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Variants such as slider-circle are reached from their page's selector, not routed.
const variantNames = new Set(DEMO_NAMES.flatMap((name) => playgroundDemos(name, name).slice(1).map((demo) => demo.name)));
const pages = DEMO_NAMES.filter((name) => !variantNames.has(name));

it.each(pages)("reserves the phone layout before %s loads", async (name) => {
  const page = document.createElement("div");
  page.innerHTML = renderToString(playground(name, name));
  if (playgroundDemos(name, name).length > 1) {
    expect(page.querySelector('[aria-label="Variant"]')?.parentElement).toHaveClass("h-11", "lg:hidden");
    expect(page.querySelector('[aria-label="Variants"]')).toHaveClass("max-lg:hidden");
  }
  expect(page.querySelector(".prose [data-testid=drawing]")).not.toBeNull();

  // Compare the space in the server HTML to the rows in the lazy demo's actual schema.
  vi.stubGlobal("requestIdleCallback", vi.fn());
  const { useComponentDemo } = await vi.importActual<typeof import("@/stories/component-demo")>("@/stories/component-demo");
  const { result } = renderHook(() => useComponentDemo(name));
  await waitFor(() => expect(result.current.status).toBe("ready"));
  const controls = Object.values(result.current.entry!.controls as ControlSchema);
  const rows = controls.filter((def) => def.kind !== "select" || !def.menuOf).map((def) => def.kind);
  if (result.current.hasLoaderSetting) rows.push("select");
  const height = page.querySelector<HTMLElement>("#demo section")?.style.height ?? "";
  const pixels = Number(height.match(/([\d.]+)px/)?.[1] ?? 0);
  const rem = Number(height.match(/([\d.]+)rem/)?.[1] ?? 0);
  const expected = rows.reduce((total, kind) => {
    if (kind === "select" || kind === "multiselect") return total + 30;
    if (kind === "number") return total + 24;
    if (kind === "boolean" || kind === "range") return total + 20;
    throw new Error(`Missing row height for ${kind}`);
  }, 0);
  expect(pixels + rem * 16).toBe(expected + Math.max(0, rows.length - 1) * 12);
});

it("keeps the selected variant and closes the phone menu when its trigger hides", async () => {
  const user = userEvent.setup();
  render(playground("slider", "Slider"));
  fireEvent.click(screen.getByRole("button", { name: "Circle" }));
  act(() => {
    desktop = false;
    media.dispatchEvent(new Event("change"));
  });
  expect(screen.getByLabelText("Variant")).toHaveTextContent("Circle");
  expect(screen.getAllByTestId("drawing")).toHaveLength(1);
  await user.click(screen.getByLabelText("Variant"));
  expect(screen.getByRole("listbox")).toBeInTheDocument();
  act(() => {
    desktop = true;
    media.dispatchEvent(new Event("change"));
  });
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(screen.getByRole("button", { name: "Circle" })).toHaveAttribute("aria-pressed", "true");
});

it("omits both variant controls for a single demo", () => {
  render(playground());
  expect(screen.queryByLabelText("Variant")).toBeNull();
  expect(screen.queryByLabelText("Variants")).toBeNull();
});

it.each(["#demo", "#%64emo"])("opens the preview for a shared %s link", (hash) => {
  window.history.replaceState(null, "", hash);
  render(playground());
  expect(screen.getByRole("tab", { name: "Preview" })).toHaveAttribute("aria-selected", "true");
  expect(scrollIntoView.mock.contexts).toContain(document.getElementById("demo"));
});

it("scrolls to a linked heading and recovers from a malformed heading", () => {
  window.history.replaceState(null, "", "#%61pi");
  render(playground());
  expect(screen.getByRole("tab", { name: "Docs" })).toHaveAttribute("aria-selected", "true");
  expect(scrollIntoView.mock.contexts).toContain(document.getElementById("api"));

  act(() => {
    window.history.replaceState(null, "", "#api%");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 });
  expect(screen.getByRole("tab", { name: "Docs" })).toHaveAttribute("aria-selected", "true");
});

it("releases the fixed playground when the full-view control becomes unavailable", () => {
  const { container } = render(playground());
  fireEvent.click(screen.getByRole("button", { name: "Full view" }));
  const frame = container.querySelector("[data-view]")!;
  expect(frame).toHaveAttribute("data-expanded");
  act(() => {
    desktop = false;
    media.dispatchEvent(new Event("change"));
  });
  expect(frame).not.toHaveAttribute("data-expanded");
  expect(frame.firstElementChild).not.toHaveClass("fixed");
});
