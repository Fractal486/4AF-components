import { act, render } from "@testing-library/react";
import { createRef } from "react";
import { MatrixLoader, matrixLoaderGeometry } from "./matrix-loader";

describe("MatrixLoader", () => {
  it("removes the grid, status, and ref while hidden and restores them when loading", () => {
    const ref = createRef<HTMLDivElement>();
    const { container, queryByRole, rerender } = render(<MatrixLoader ref={ref} loading={false} label="Working" />);
    expect(container).toBeEmptyDOMElement();
    expect(ref.current).toBeNull();
    rerender(<MatrixLoader ref={ref} loading label="Working" />);
    expect(queryByRole("status", { name: "Working" })).toBe(ref.current);
    expect(ref.current?.querySelectorAll("i")).toHaveLength(16);
    expect(ref.current).not.toHaveAttribute("loading");
    rerender(<MatrixLoader ref={ref} loading={false} label="Working" />);
    expect(container).toBeEmptyDOMElement();
    expect(queryByRole("status")).not.toBeInTheDocument();
    expect(ref.current).toBeNull();
    rerender(<MatrixLoader label="Working" />);
    expect(queryByRole("status", { name: "Working" })).toBeInTheDocument();
  });

  it("renders the selected pattern as a 4×4 grid", async () => {
    const { container } = render(<MatrixLoader variant="hash" size="md" duration={2} />);
    // Hash's random timing arrives on the next frame, after the server-matching first paint.
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    const root = container.querySelector('[data-slot="matrix-loader"]');
    const dots = root?.querySelectorAll(":scope > i");

    expect(root).toHaveAttribute("data-variant", "hash");
    expect(root).toHaveAttribute("data-size", "md");
    expect(root?.getAttribute("style") ?? "").toContain("--matrix-cycle: 2s");
    expect(root?.getAttribute("style") ?? "").toContain("--matrix-n: 4");
    expect(dots).toHaveLength(16);
    // Hash gives every dot its own random start point and cycle length once mounted.
    const timings = Array.from(dots ?? [], (dot) => (dot as HTMLElement).style.animationDuration);
    expect(timings.every((value) => /^calc\(\d/.test(value))).toBe(true);
    expect(new Set(timings).size).toBeGreaterThan(1);
    expect((dots?.[0] as HTMLElement).style.animationDelay).toMatch(/^calc\(-/);
  });

  it("renders a 5×5 grid of round dots", () => {
    const { container } = render(<MatrixLoader grid={5} shape="dot" />);
    const root = container.querySelector('[data-slot="matrix-loader"]');

    expect(root).toHaveAttribute("data-grid", "5");
    expect(root).toHaveAttribute("data-shape", "dot");
    expect(root?.getAttribute("style") ?? "").toContain("--matrix-n: 5");
    expect(root?.querySelectorAll(":scope > i")).toHaveLength(25);
  });

  it("runs the newer patterns on their own keyframes and default cycle", () => {
    const { container } = render(<MatrixLoader variant="attention" grid={5} />);
    const root = container.querySelector('[data-slot="matrix-loader"]')!;
    const dots = root.querySelectorAll<HTMLElement>(":scope > i");

    expect(root.getAttribute("style")).toContain("--matrix-cycle: 1.8s");
    expect(getComputedStyle(dots[0]!).animationName).toBe("matrix-attention");
    // Rows sweep down: the second row starts 0.28s into the 1.8s cycle.
    expect(dots[5]?.style.animationDelay).toBe(`calc(${0.28 / 1.8} * var(--matrix-cycle))`);
  });

  it("composes backprop's forward and backward passes", () => {
    const { container } = render(<MatrixLoader variant="backprop" duration={2} />);
    const dot = container.querySelector<HTMLElement>('[data-slot="matrix-loader"] > i');

    expect(container.firstElementChild?.getAttribute("style") ?? "").toContain("--matrix-cycle: 2s");
    expect(getComputedStyle(dot!).animationName.split(", ")).toEqual(["matrix-backprop", "matrix-backprop"]);
    expect(dot?.style.animationDelay.split(", ")).toHaveLength(2);
  });

  it("provides an optional status name and hides unlabeled decoration", () => {
    const labeled = render(<MatrixLoader label="Loading results" />);
    expect(labeled.getByRole("status", { name: "Loading results" })).toBeInTheDocument();

    const unlabeled = render(<MatrixLoader />);
    expect(unlabeled.container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("keeps its size across grids and lays each out on whole device pixels", () => {
    // jsdom reports a 1× display.
    const { container, rerender } = render(<MatrixLoader grid={8} size="lg" />);
    const root = () => container.firstElementChild as HTMLElement;
    const style = () => root().getAttribute("style") ?? "";
    expect(root()).toHaveAttribute("data-grid", "8");
    expect(container.querySelectorAll(":scope > div > i")).toHaveLength(64);
    expect(style()).toContain("--matrix-dot: 2px");
    expect(style()).toContain("--matrix-gap: 1px");
    const sizeClass = root().className;

    rerender(<MatrixLoader grid={4} size="lg" />);
    expect(style()).toContain("--matrix-dot: 4px");
    expect(style()).toContain("--matrix-gap: 3px");
    // The box comes from the size alone; only the grid's own variables change.
    expect(root().className).toBe(sizeClass);

    // At 1× a 14px box has no whole-pixel 8×8: small falls back to the largest it can draw.
    rerender(<MatrixLoader grid={8} size="sm" />);
    expect(root()).toHaveAttribute("data-grid", "7");
    rerender(<MatrixLoader grid={12 as never} size="lg" />);
    expect(root()).toHaveAttribute("data-grid", "8");
  });

  it("snaps to device pixels on scaled displays", () => {
    // At 125% a 1px gap would be 1.25 device pixels; the layout is in whole device pixels.
    const geometry = matrixLoaderGeometry("lg", 8, 1.25)!;
    expect(geometry.dot * 1.25).toBe(Math.round(geometry.dot * 1.25));
    expect(geometry.gap * 1.25).toBe(Math.round(geometry.gap * 1.25));
    expect(matrixLoaderGeometry("sm", 8, 1)).toBeNull();
  });

  it("re-snaps the grid after consecutive display-density changes", () => {
    const queries = new Map<string, EventTarget>();
    const media = vi.spyOn(window, "matchMedia").mockImplementation((query) => {
      const target = new EventTarget();
      queries.set(query, target);
      return target as MediaQueryList;
    });
    try {
      vi.stubGlobal("devicePixelRatio", 1);
      const { container, unmount } = render(<MatrixLoader size="lg" grid={8} />);
      const root = container.firstElementChild as HTMLElement;
      let previous = 1;
      for (const dpr of [1.25, 1.5]) {
        vi.stubGlobal("devicePixelRatio", dpr);
        act(() => queries.get(`(resolution: ${previous}dppx)`)!.dispatchEvent(new Event("change")));
        expect(root.style.getPropertyValue("--matrix-dot")).toBe(`${matrixLoaderGeometry("lg", 8, dpr)!.dot}px`);
        previous = dpr;
      }
      unmount();
    } finally {
      media.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("colors the dots from a palette, ink by default", () => {
    const { container, rerender } = render(<MatrixLoader />);
    const root = () => container.firstElementChild as HTMLElement;
    expect(root()).toHaveAttribute("data-palette", "ink");
    expect(root().getAttribute("style") ?? "").toContain("--matrix-active: var(--foreground)");

    rerender(<MatrixLoader palette="ember" />);
    expect(root()).toHaveAttribute("data-palette", "ember");
    // A colored palette draws white dots through its ramp filter.
    expect(root().getAttribute("style") ?? "").toContain("--matrix-active: white");
    expect(root().getAttribute("style") ?? "").toMatch(/filter: url\("?#matrix-ramp-[a-zA-Z0-9-]+"?\)/);
    expect(root().querySelector("filter feComponentTransfer")).not.toBeNull();
    // The resting layer holds one still dot per animated dot.
    expect(root().querySelectorAll('[data-slot="matrix-loader-rest"] > b')).toHaveLength(16);
  });

  it("lets the dots touch without gaps, so every grid fits", () => {
    const { container } = render(<MatrixLoader grid={8} size="sm" gaps={false} />);
    const root = container.firstElementChild as HTMLElement;
    // At 1× a 14px box fits no 8×8 grid with gaps, but eight 1px dots fit without them.
    expect(root).toHaveAttribute("data-grid", "8");
    expect(root).toHaveAttribute("data-gaps", "false");
    expect(root.getAttribute("style") ?? "").toContain("--matrix-gap: 0px");
    expect(root.getAttribute("style") ?? "").toContain("--matrix-dot: 1px");
  });
});
