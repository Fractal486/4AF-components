import { cva } from "class-variance-authority";

// `isolate` gives the canvas its own stacking context, so it can sit at -z-10 behind
// children without escaping beneath the root's own background. The CSS stand-in shows only
// once WebGL is known to be unavailable: before the first frame the root is its plain
// background, so the intro starts from blank rather than from a flash of the finished light.
export const pixelHorizonVariants = cva(
  "relative isolate overflow-hidden data-[renderer=fallback]:[background-image:var(--pixel-horizon-fallback)]",
);

// The canvas fades in over the CSS fallback once its first frame is drawn. Without WebGL
// it never becomes ready and the fallback remains the background.
export const pixelHorizonCanvasVariants = cva(
  "pointer-events-none absolute inset-0 -z-10 block size-full opacity-0 transition-[opacity] duration-(--duration-slower) ease-out data-ready:opacity-100",
);
