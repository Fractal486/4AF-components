import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { ComponentDrawing } from "./component-drawing";

const drawing = {
  title: "Button",
  svg: '<svg role="img" aria-label="Button dimensional drawing" viewBox="0 0 1700 1060"></svg>',
  sheetUrl: "/drawings/button.html",
  filmUrl: "/drawings/button-motion.mp4",
};

let reduced = false;
let media: MediaQueryList;
const intersections = new Map<Element, (visible: boolean) => void>();

beforeEach(() => {
  reduced = false;
  media = new EventTarget() as MediaQueryList;
  Object.defineProperty(media, "matches", { get: () => reduced });
  const original = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    query === "(prefers-reduced-motion: reduce)" ? media : original(query),
  );
  vi.stubGlobal("IntersectionObserver", class {
    private target?: Element;
    constructor(private callback: IntersectionObserverCallback) {}
    observe(target: Element) {
      this.target = target;
      intersections.set(target, (visible) => this.callback(
        [{ target, isIntersecting: visible } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      ));
    }
    disconnect() {
      if (this.target) intersections.delete(this.target);
    }
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  intersections.clear();
});

it("replaces the server-rendered film with the sheet after reduced-motion hydration", () => {
  reduced = true;
  const container = document.createElement("div");
  container.innerHTML = renderToString(<ComponentDrawing {...drawing} />);
  expect(container.querySelector("video")).not.toHaveAttribute("src");
  document.body.append(container);

  render(<ComponentDrawing {...drawing} />, { container, hydrate: true });

  expect(screen.getByRole("img", { name: "Button dimensional drawing" })).toBeInTheDocument();
  expect(container.querySelector("video")).toBeNull();
});

it("fits the measured closing border of a 960 × 540 preview to the drawing", () => {
  const { container } = render(<ComponentDrawing {...drawing} filmBorder={[80, 20, 800, 500]} />);
  expect(container.querySelector("video")).toHaveStyle({
    left: "-10%", top: "-4%", width: "120%", height: "108%",
  });
});

it("attaches the film URL and plays only on first visibility, including after a source change", () => {
  const { container, rerender } = render(<ComponentDrawing {...drawing} />);
  const first = container.querySelector("video")!;
  expect(screen.queryByRole("img", { name: "Button dimensional drawing" })).not.toBeInTheDocument();
  expect(first).not.toHaveAttribute("src");
  intersections.get(first.closest("button")!)!(false);
  expect(first).not.toHaveAttribute("src");
  expect(first.play).not.toHaveBeenCalled();
  intersections.get(first.closest("button")!)!(true);
  expect(first).toHaveAttribute("src", drawing.filmUrl);
  expect(first.play).toHaveBeenCalledOnce();
  expect(intersections.has(first.closest("button")!)).toBe(false);

  rerender(<ComponentDrawing {...drawing} filmUrl="/drawings/next.mp4" />);
  const next = container.querySelector("video")!;
  expect(next).not.toHaveAttribute("src");
  intersections.get(next.closest("button")!)!(true);
  expect(next).toHaveAttribute("src", "/drawings/next.mp4");
});

it("switches between the film and static sheet as the device preference changes", () => {
  const { container } = render(<ComponentDrawing {...drawing} />);
  const initial = container.querySelector("video")!;
  expect(initial).not.toHaveAttribute("src");

  act(() => { reduced = true; media.dispatchEvent(new Event("change")); });
  expect(screen.getByRole("img", { name: "Button dimensional drawing" })).toBeInTheDocument();
  expect(container.querySelector("video")).toBeNull();

  act(() => { reduced = false; media.dispatchEvent(new Event("change")); });
  const restored = container.querySelector("video")!;
  expect(restored).not.toHaveAttribute("src");
  intersections.get(restored.closest("button")!)!(true);
  expect(restored).toHaveAttribute("src", drawing.filmUrl);
  expect(screen.queryByRole("img", { name: "Button dimensional drawing" })).not.toBeInTheDocument();
  expect(restored).toHaveClass("opacity-0");
  fireEvent.playing(restored);
  expect(restored).not.toHaveClass("opacity-0");
  expect(screen.queryByRole("img", { name: "Button dimensional drawing" })).not.toBeInTheDocument();
  fireEvent.error(restored);
  expect(screen.getByRole("img", { name: "Button dimensional drawing" })).toBeVisible();
});

it("returns to the completed sheet only after the lightbox finishes closing", async () => {
  const { container } = render(<ComponentDrawing {...drawing} />);
  const trigger = screen.getByRole("button", { name: "Open the Button drawing" });
  const preview = trigger.firstElementChild!;
  const film = container.querySelector("video")!;
  intersections.get(trigger)!(true);
  fireEvent.playing(film);
  const previewBounds = vi.spyOn(preview, "getBoundingClientRect").mockReturnValue(new DOMRect(30, 200, 415, 255));
  const openingPose = vi.fn();
  const originalBounds = HTMLDivElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLDivElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLDivElement) {
    if (this.matches('[role="dialog"][data-starting-style]')) {
      openingPose(this.style.getPropertyValue("--from-scale"), this.classList.contains("data-starting-style:transition-none"));
    }
    return this.querySelector(':scope > [role="dialog"]')
      ? new DOMRect(100, 40, 850, 530)
      : originalBounds.call(this);
  });

  fireEvent.click(trigger);
  const popup = await screen.findByRole("dialog");
  expect(openingPose).toHaveBeenCalledWith("0.5", true);
  expect(popup.style.getPropertyValue("--from-scale")).toBe("0.5");
  expect(popup.style.getPropertyValue("--from-y")).toBe("22.5px");
  expect(preview).not.toBeVisible();
  expect(film).not.toBeInTheDocument();

  vi.stubGlobal("BASE_UI_ANIMATIONS_DISABLED", false);
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => { finish = resolve; });
  const animations = vi.spyOn(popup, "getAnimations").mockReturnValue([{ finished } as unknown as Animation]);
  previewBounds.mockReturnValue(new DOMRect(30, 120, 415, 255));
  fireEvent.keyDown(popup, { key: "Escape" });
  await waitFor(() => expect(animations).toHaveBeenCalled());
  expect(popup.style.getPropertyValue("--from-y")).toBe("-57.5px");
  expect(preview).not.toBeVisible();
  expect(popup).toBeInTheDocument();

  await act(async () => { finish(); });
  await waitFor(() => expect(popup).not.toBeInTheDocument());
  expect(preview.querySelector("svg")).toBeVisible();
  expect(container.querySelector("video")).toBeNull();
});

it("keeps paint and use references local to the enlarged drawing", async () => {
  const svg = '<svg><style>.hatched{fill:url(#sheet-hatch)}</style><defs><pattern id="sheet-hatch"></pattern></defs><rect id="sheet-box" class="hatched"/><use href="#sheet-box"/></svg>';
  const { container } = render(<ComponentDrawing {...drawing} svg={svg} filmUrl={undefined} />);
  fireEvent.click(screen.getByRole("button", { name: "Open the Button drawing" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.querySelector("style")).toHaveTextContent("url(#dialog-sheet-hatch)");
  expect(dialog.querySelector("pattern")).toHaveAttribute("id", "dialog-sheet-hatch");
  expect(dialog.querySelector("use")).toHaveAttribute("href", "#dialog-sheet-box");
  expect(dialog.querySelector("rect")).toHaveAttribute("id", "dialog-sheet-box");
  expect(container.querySelector("use")).toHaveAttribute("href", "#sheet-box");
});

it("pans a zoomed sheet vertically to both edges of its dialog", async () => {
  render(<ComponentDrawing {...drawing} />);
  fireEvent.click(screen.getByRole("button", { name: "Open the Button drawing" }));
  const control = await screen.findByRole("button", { name: "Zoom in" });
  const sheet = control.firstElementChild as HTMLElement;
  Object.defineProperties(control, { clientWidth: { value: 320 }, clientHeight: { value: 200 } });
  Object.defineProperties(sheet, { offsetWidth: { value: 320 }, offsetHeight: { value: 200 } });
  fireEvent.click(control);
  fireEvent.keyDown(control, { key: "ArrowDown" });
  expect(sheet.style.translate).toBe("0px -20px");
  fireEvent.pointerDown(control, { button: 0, pointerId: 1, clientY: 400 });
  fireEvent.pointerMove(control, { pointerId: 1, clientY: 1000 });
  expect(sheet.style.translate).toBe("0px 300px");
  fireEvent.pointerMove(control, { pointerId: 1, clientY: 0 });
  expect(sheet.style.translate).toBe("0px -300px");
  fireEvent.pointerUp(control, { pointerId: 1 });
});

it("holds a loader over the drawing until its film starts playing", () => {
  const { container } = render(<ComponentDrawing {...drawing} />);
  const video = container.querySelector("video")!;
  expect(container.querySelector('[data-slot="loader"]')).toBeInTheDocument();

  intersections.get(video.closest("button")!)!(true);
  expect(container.querySelector('[data-slot="loader"]')).toBeInTheDocument();
  fireEvent.playing(video);
  expect(container.querySelector('[data-slot="loader"]')).toBeNull();
});

it("hands over to the sharp vector sheet when the film ends", () => {
  const { container } = render(<ComponentDrawing {...drawing} />);
  const video = container.querySelector("video")!;
  intersections.get(video.closest("button")!)!(true);
  fireEvent.playing(video);
  expect(screen.queryByRole("img", { name: "Button dimensional drawing" })).toBeNull();

  fireEvent.ended(video);
  expect(screen.getByRole("img", { name: "Button dimensional drawing" })).toBeInTheDocument();
  expect(video).toHaveClass("opacity-0", "transition-[opacity]");
});
