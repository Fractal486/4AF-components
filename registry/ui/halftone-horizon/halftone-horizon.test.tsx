import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { HalftoneHorizon } from "./halftone-horizon";

// The default jsdom path exercises the CSS gradient. The lifecycle test supplies a drawing context.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function root() {
  return document.querySelector<HTMLElement>("[data-slot=halftone-horizon]")!;
}

const RAMP = ["oklch(0.1 0.02 30)", "oklch(0.5 0.15 35)", "oklch(0.9 0.05 60)"];

describe("HalftoneHorizon", () => {
  it("renders children over a decorative canvas and forwards props and refs", () => {
    const ref = createRef<HTMLDivElement>();
    render(
      <HalftoneHorizon ref={ref} id="hero" aria-label="Launch" className="min-h-96">
        <h1>Ship it</h1>
      </HalftoneHorizon>,
    );

    const element = root();
    expect(ref.current).toBe(element);
    expect(element).toHaveAttribute("id", "hero");
    expect(element).toHaveAttribute("aria-label", "Launch");
    expect(element).toHaveClass("relative", "isolate", "overflow-hidden", "min-h-96");
    expect(screen.getByRole("heading", { name: "Ship it" }).parentElement).toBe(element);

    const canvas = element.querySelector("canvas")!;
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveAttribute("data-slot", "halftone-horizon-canvas");
    expect(canvas).toHaveClass("pointer-events-none", "-z-10");
  });

  it("exposes direction and animation on the element", () => {
    const { rerender } = render(<HalftoneHorizon />);
    expect(root()).toHaveAttribute("data-direction", "top");
    expect(root()).toHaveAttribute("data-animate", "true");

    rerender(<HalftoneHorizon direction="left" animate={false} />);
    expect(root()).toHaveAttribute("data-direction", "left");
    expect(root()).toHaveAttribute("data-animate", "false");
  });

  it("falls back to a paused CSS gradient without WebGL", () => {
    render(<HalftoneHorizon />);

    expect(root()).toHaveAttribute("data-renderer", "fallback");
    expect(root()).toHaveAttribute("data-state", "paused");
    expect(root().querySelector("canvas")).not.toHaveAttribute("data-ready");
  });

  it("settles an in-progress intro on pause and resumes drift without replaying it", () => {
    vi.useFakeTimers();
    const noop = () => {};
    const gl = {
      createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}),
      getShaderParameter: () => true, getProgramParameter: () => true,
      getAttribLocation: () => 0, getUniformLocation: (_program: unknown, name: string) => name,
      shaderSource: noop, compileShader: noop, attachShader: noop, linkProgram: noop, useProgram: noop,
      bindBuffer: noop, bufferData: noop, enableVertexAttribArray: noop, vertexAttribPointer: noop, viewport: noop,
      uniform1f: vi.fn(), uniform2f: noop, uniform4f: noop, uniform3fv: noop, uniform4fv: noop,
      drawArrays: vi.fn(), deleteBuffer: noop, deleteProgram: noop, deleteShader: noop,
    };
    const pixels = { clearRect: noop, fillRect: noop, getImageData: () => ({ data: [0, 0, 0, 255] }) };
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(kind => (
      kind === "webgl" ? gl as unknown as WebGLRenderingContext : pixels as unknown as CanvasRenderingContext2D
    ));
    const view = (animate: boolean) => <HalftoneHorizon animate={animate} intro={10} hover={false} />;
    const { rerender } = render(view(true));
    const latestIntro = () => gl.uniform1f.mock.calls.filter(([name]) => name === "uIntro").at(-1)?.[1];
    vi.advanceTimersByTime(80);
    expect(root()).toHaveAttribute("data-renderer", "webgl");
    expect(latestIntro()).toBeGreaterThan(0);

    rerender(view(false));
    vi.advanceTimersToNextFrame();
    expect(root()).toHaveAttribute("data-state", "paused");
    expect(latestIntro()).toBe(0);
    const stillFrameCount = gl.drawArrays.mock.calls.length;
    vi.advanceTimersByTime(200);
    expect(gl.drawArrays).toHaveBeenCalledTimes(stillFrameCount);

    rerender(view(true));
    vi.advanceTimersByTime(80);
    expect(root()).toHaveAttribute("data-state", "playing");
    expect(gl.drawArrays.mock.calls.length).toBeGreaterThan(stillFrameCount);
    expect(latestIntro()).toBe(0);
  });

  it("draws the fallback gradient from the dark edge toward the light", () => {
    const { rerender } = render(<HalftoneHorizon colors={RAMP} />);
    const gradient = () => root().style.backgroundImage;

    // `to bottom` is the default direction, which CSS serialization omits.
    expect(gradient()).toMatch(/^linear-gradient\((to bottom, )?oklch\(/);
    expect(gradient().match(/oklch\(/g)).toHaveLength(RAMP.length);

    rerender(<HalftoneHorizon colors={RAMP} direction="right" />);
    expect(gradient()).toContain("linear-gradient(to left,");
    rerender(<HalftoneHorizon colors={RAMP} direction="bottom" />);
    expect(gradient()).toContain("linear-gradient(to top,");
    rerender(<HalftoneHorizon colors={RAMP} direction="left" />);
    expect(gradient()).toContain("linear-gradient(to right,");
  });

  it("draws one color in shades, and uses an explicit ramp only when it has two stops", () => {
    const { rerender } = render(<HalftoneHorizon color="var(--ring)" />);
    expect(root().style.backgroundImage).toContain("oklch(from var(--ring)");

    rerender(<HalftoneHorizon color="var(--ring)" colors={["var(--background)"]} />);
    expect(root().style.backgroundImage).toContain("oklch(from var(--ring)");

    rerender(<HalftoneHorizon color="var(--ring)" colors={["var(--background)", "var(--foreground)"]} />);
    expect(root().style.backgroundImage).not.toContain("var(--ring)");
    expect(root().style.backgroundImage).toContain("var(--background), var(--foreground)");
  });

  it("draws a built-in palette until color or colors overrides it", () => {
    const { rerender } = render(<HalftoneHorizon />);
    expect(root()).toHaveAttribute("data-palette", "ember");

    rerender(<HalftoneHorizon palette="ink" />);
    expect(root()).toHaveAttribute("data-palette", "ink");
    expect(root().style.backgroundImage).toContain("var(--background), var(--muted)");

    rerender(<HalftoneHorizon palette="ring" />);
    expect(root().style.backgroundImage).toContain("oklch(from var(--ring)");

    rerender(<HalftoneHorizon palette="ink" color="var(--ring)" />);
    expect(root()).toHaveAttribute("data-palette", "custom");
    expect(root().style.backgroundImage).not.toContain("var(--muted)");
  });

  it("lets caller styles override the fallback background", () => {
    render(<HalftoneHorizon style={{ backgroundImage: "none", minHeight: 200 }} />);

    expect(root().style.backgroundImage).toBe("none");
    expect(root().style.minHeight).toBe("200px");
  });
});
