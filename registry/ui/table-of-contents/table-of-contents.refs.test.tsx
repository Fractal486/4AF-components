import { act, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { vi } from "vitest";
import { TableOfContents } from "./table-of-contents";
import { TableOfContentsLines } from "../table-of-contents-lines/table-of-contents-lines";

vi.mock("@/registry/lib/table-of-contents-tracking", () => ({
  useTableOfContentsTracking: () => ({
    visibleIds: ["last"], currentId: "last", scrollVisibleIds: [], scrollTo: vi.fn(),
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each([
  ["rail", TableOfContents, 40],
  ["lines", TableOfContentsLines, 43],
] as const)("%s table of contents forwarded refs", (_name, Component, startPadding) => {
  it.each(["object", "callback"])("retains edge padding and active scrolling with a %s ref", (kind) => {
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.tagName === "UL" ? 300 + getPadding(this) : 20;
    });
    const originalMatchMedia = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ ...originalMatchMedia(query), matches: true }));
    const objectRef = createRef<HTMLElement>();
    const cleanup = vi.fn();
    const callbackRef = vi.fn(() => cleanup);
    const ref = kind === "object" ? objectRef : callbackRef;
    const { unmount } = render(<Component ref={ref} items={[
      { id: "first", title: "First" }, { id: "last", title: "Last" },
    ]} />);
    const nav = screen.getByRole("navigation");
    if (kind === "object") expect(objectRef.current).toBe(nav);
    else expect(callbackRef).toHaveBeenCalledWith(nav);
    expect(nav.querySelector("ul")).toHaveStyle({ paddingBlockStart: `${startPadding}px`, paddingBlockEnd: "40px" });
    expect(nav.scrollTop).toBe(200);
    unmount();
    if (kind === "object") expect(objectRef.current).toBeNull();
    else expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("removes end padding after a constrained list grows enough to fit its rows", () => {
    let viewportHeight = 160;
    const callbacks = new Set<() => void>();
    vi.stubGlobal("ResizeObserver", class {
      constructor(private readonly callback: () => void) { callbacks.add(callback); }
      observe() {}
      disconnect() { callbacks.delete(this.callback); }
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => viewportHeight);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.tagName === "UL" ? 140 + getPadding(this) : 20;
    });
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return parseFloat(this.parentElement?.style.paddingBlockStart ?? "0") + 20 *
        Array.from(this.parentElement?.querySelectorAll("[data-toc-id]") ?? []).indexOf(this);
    });
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return Math.max(viewportHeight, 140 + getPadding(this.querySelector("ul")));
    });

    render(<Component items={Array.from({ length: 7 }, (_, index) => ({
      id: index === 6 ? "last" : `entry-${index}`, title: `Heading ${index + 1}`,
    }))} />);
    const nav = screen.getByRole("navigation");
    const list = nav.querySelector("ul")!;
    const baseInset = startPadding - 40;
    const rail = list.querySelector("path");
    const marker = rail?.nextElementSibling;
    const initialRail = rail?.getAttribute("d");
    const initialMarker = marker?.getAttribute("d");
    const resize = (height: number) => {
      viewportHeight = height;
      // ResizeObserver first sees the viewport change and then the applied list padding.
      act(() => [...callbacks].forEach((measure) => measure()));
      act(() => [...callbacks].forEach((measure) => measure()));
    };

    expect(list).toHaveStyle({ paddingBlockStart: `${baseInset}px`, paddingBlockEnd: "0px" });
    expect(nav).not.toHaveAttribute("data-overflow-bottom");

    resize(100);
    expect(list).toHaveStyle({ paddingBlockStart: `${startPadding}px`, paddingBlockEnd: "40px" });
    expect(nav).toHaveAttribute("data-overflow-bottom");
    if (rail && marker) {
      expect(rail).toHaveAttribute("d", "M 1 44 L 1 176");
      expect(marker).toHaveAttribute("d", "M 1 40 L 1 180");
    }

    resize(160);
    expect(list).toHaveStyle({ paddingBlockStart: `${baseInset}px`, paddingBlockEnd: "0px" });
    expect(nav).not.toHaveAttribute("data-overflow-bottom");
    if (rail && marker) {
      expect(rail).toHaveAttribute("d", initialRail);
      expect(marker).toHaveAttribute("d", initialMarker);
    }
  });
});

function getPadding(list: HTMLElement | null) {
  return (parseFloat(list?.style.paddingBlockStart ?? "") || 0) +
    (parseFloat(list?.style.paddingBlockEnd ?? "") || 0);
}
