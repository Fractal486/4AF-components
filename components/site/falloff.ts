/**
 * A gradient that holds `peak` up to `from`, then falls to nothing at `to` along a raised
 * cosine, which is flat at both ends: a ramp with a kink at either end shows as a line.
 */
export function cosineFalloff(color: (alpha: number) => string, peak: number, from: string, to: string) {
  const steps = 12;
  const stops = Array.from({ length: steps + 1 }, (_, step) => {
    const t = step / steps;
    const alpha = (peak * (1 + Math.cos(Math.PI * t))) / 2;
    return `${color(alpha)} calc(${from} + (${to} - ${from}) * ${t})`;
  });
  return `linear-gradient(to right, ${color(peak)} 0, ${stops.join(", ")})`;
}
