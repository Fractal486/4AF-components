import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { PixelHorizon } from "./pixel-horizon";

// jsdom has no WebGL (or 2D) canvas, so every render here takes the CSS gradient fallback.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The CSS stand-in, which the root shows only once WebGL is known to be unavailable. */
function fallback() {
  return root().style.getPropertyValue("--pixel-horizon-fallback");
}

function root() {
  return document.querySelector<HTMLElement>("[data-slot=pixel-horizon]")!;
}

const RAMP = ["oklch(0.1 0.02 280)", "oklch(0.5 0.25 275)", "oklch(0.8 0.1 285)"];

describe("PixelHorizon", () => {
  it("renders children over a decorative canvas and forwards props and refs", () => {
    const ref = createRef<HTMLDivElement>();
    render(
      <PixelHorizon ref={ref} id="hero" aria-label="Launch" className="min-h-96">
        <h1>Ship it</h1>
      </PixelHorizon>,
    );

    const element = root();
    expect(ref.current).toBe(element);
    expect(element).toHaveAttribute("id", "hero");
    expect(element).toHaveAttribute("aria-label", "Launch");
    expect(element).toHaveClass("relative", "isolate", "overflow-hidden", "min-h-96");
    expect(screen.getByRole("heading", { name: "Ship it" }).parentElement).toBe(element);

    const canvas = element.querySelector("canvas")!;
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveAttribute("data-slot", "pixel-horizon-canvas");
    expect(canvas).toHaveClass("pointer-events-none", "-z-10");
  });

  it("falls back to a paused CSS gradient without WebGL", () => {
    render(<PixelHorizon animate={false} />);

    expect(root()).toHaveAttribute("data-renderer", "fallback");
    expect(root()).toHaveAttribute("data-state", "paused");
    expect(root()).toHaveAttribute("data-animate", "false");
    expect(root().querySelector("canvas")).not.toHaveAttribute("data-ready");
  });

  it("draws the fallback arch through every stop, back to the background", () => {
    render(<PixelHorizon colors={RAMP} />);
    const gradient = fallback();

    expect(gradient).toMatch(/^radial-gradient\(/);
    expect(gradient.match(/oklch\(/g)).toHaveLength(RAMP.length + 1);
  });

  it("draws one color in shades, and uses an explicit ramp only when it has two stops", () => {
    const { rerender } = render(<PixelHorizon color="var(--ring)" />);
    expect(fallback()).toContain("oklch(from var(--ring)");

    rerender(<PixelHorizon color="var(--ring)" colors={["var(--background)"]} />);
    expect(fallback()).toContain("oklch(from var(--ring)");

    rerender(<PixelHorizon color="var(--ring)" colors={["var(--background)", "var(--foreground)"]} />);
    expect(fallback()).not.toContain("var(--ring)");
    expect(fallback()).toContain("var(--foreground)");
  });

  it("draws a built-in palette until color or colors overrides it", () => {
    const { rerender } = render(<PixelHorizon />);
    expect(root()).toHaveAttribute("data-palette", "indigo");

    rerender(<PixelHorizon palette="ink" />);
    expect(root()).toHaveAttribute("data-palette", "ink");
    expect(fallback()).toContain("var(--muted)");

    rerender(<PixelHorizon palette="ink" color="var(--ring)" />);
    expect(root()).toHaveAttribute("data-palette", "custom");
    expect(fallback()).not.toContain("var(--muted)");
  });
});
