import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { AsciiHorizon } from "./ascii-horizon";

// jsdom has no WebGL (or 2D) canvas, so every render here takes the CSS fallback.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The CSS stand-in, which the root shows only once WebGL is known to be unavailable. */
function fallback() {
  return root().style.getPropertyValue("--ascii-horizon-fallback");
}

function root() {
  return document.querySelector<HTMLElement>("[data-slot=ascii-horizon]")!;
}

describe("AsciiHorizon", () => {
  it("renders children over a decorative canvas and forwards props and refs", () => {
    const ref = createRef<HTMLDivElement>();
    render(
      <AsciiHorizon ref={ref} id="hero" aria-label="Launch" className="min-h-96">
        <h1>Ship it</h1>
      </AsciiHorizon>,
    );

    const element = root();
    expect(ref.current).toBe(element);
    expect(element).toHaveAttribute("id", "hero");
    expect(element).toHaveAttribute("aria-label", "Launch");
    expect(element).toHaveClass("relative", "isolate", "overflow-hidden", "min-h-96");
    expect(screen.getByRole("heading", { name: "Ship it" }).parentElement).toBe(element);

    const canvas = element.querySelector("canvas")!;
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveAttribute("data-slot", "ascii-horizon-canvas");
    expect(canvas).toHaveClass("pointer-events-none", "-z-10");
  });

  it("falls back to a paused CSS glow without WebGL", () => {
    render(<AsciiHorizon />);

    expect(root()).toHaveAttribute("data-renderer", "fallback");
    expect(root()).toHaveAttribute("data-state", "paused");
    expect(root()).toHaveAttribute("data-animate", "true");
    expect(root().querySelector("canvas")).not.toHaveAttribute("data-ready");
    expect(fallback()).toContain("radial-gradient(");
    // Shown through a class keyed to the fallback renderer, so it can't flash before WebGL.
    expect(root().className).toContain("data-[renderer=fallback]:[background-image:var(--ascii-horizon-fallback)]");
  });

  it("draws a built-in palette until color or background overrides it", () => {
    const { rerender } = render(<AsciiHorizon palette="ink" />);
    expect(root()).toHaveAttribute("data-palette", "ink");
    expect(root().style.backgroundColor).toBe("var(--background)");
    expect(fallback()).toContain("var(--foreground)");

    rerender(<AsciiHorizon palette="ink" color="var(--ring)" />);
    expect(root()).toHaveAttribute("data-palette", "custom");
    expect(fallback()).toContain("var(--ring)");

    rerender(<AsciiHorizon background="var(--muted)" animate={false} />);
    expect(root()).toHaveAttribute("data-palette", "custom");
    expect(root()).toHaveAttribute("data-animate", "false");
    expect(root().style.backgroundColor).toBe("var(--muted)");
  });

  it("lets caller styles override the fallback background", () => {
    render(<AsciiHorizon style={{ backgroundImage: "none", minHeight: 200 }} />);

    expect(root().style.backgroundImage).toBe("none");
    expect(root().style.minHeight).toBe("200px");
  });
});
