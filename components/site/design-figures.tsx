import { Button } from "@/registry/ui/button/button";
import { cn } from "@/registry/lib/cn";
import dataTableDrawing from "../../content/anatomy/data-table.json";
import { DataTableAnatomy } from "./data-table-anatomy";
import { LoaderAnatomy } from "./loader-anatomy";
import { BlueprintGrid } from "./blueprint-grid";
import { Figure, Label } from "./figure";

/**
 * Live illustrations for the reference pages.
 */

/* Type scale ------------------------------------------------------------------------------- */

const typeScale = [
  { size: 36, className: "text-3xl font-semibold", role: "Heading" },
  { size: 28, className: "text-2xl font-semibold", role: "Heading" },
  { size: 22, className: "text-xl font-semibold", role: "Heading" },
  { size: 18, className: "text-lg font-semibold", role: "Heading" },
  { size: 15, className: "text-base", role: "Body copy" },
  { size: 13, className: "text-sm", role: "Default UI" },
  { size: 12, className: "text-xs", role: "Compact text" },
  { size: 11, className: "font-mono text-2xs", role: "Technical label" },
];

function TypeFigure() {
  return (
    <Figure>
      <div className="flex flex-col divide-y divide-border">
        {typeScale.map((step) => (
          <div key={step.size} className="flex items-baseline gap-4 py-2 first:pt-0 last:pb-0">
            <Label className="w-8 shrink-0 text-right">{step.size}</Label>
            <span className={cn("min-w-0 flex-1 truncate text-foreground", step.className)}>
              {step.role}
            </span>
          </div>
        ))}
      </div>
    </Figure>
  );
}

/* Concentric radii ------------------------------------------------------------------------- */

function Nested({ inner, verdict }: { inner: number; verdict: string }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="w-full max-w-56 rounded-[14px] bg-surface p-1 shadow-border">
        <div
          className="flex h-20 items-center justify-center bg-muted"
          style={{ borderRadius: inner }}
        >
          <Label>
            14 − 4 {inner === 10 ? "=" : "≠"} {inner}
          </Label>
        </div>
      </div>
      <Label>{verdict}</Label>
    </div>
  );
}

function RadiiFigure() {
  return (
    <Figure caption="Outer radius = inner radius + padding. Reusing the outer radius inside leaves a thick corner.">
      <div className="grid grid-cols-2 gap-6">
        <Nested inner={10} verdict="concentric" />
        <Nested inner={14} verdict="same radius" />
      </div>
    </Figure>
  );
}

/* Control scale ---------------------------------------------------------------------------- */

const controlSizes = [
  { size: "xs", height: 24, radius: 6 },
  { size: "sm", height: 30, radius: 6 },
  { size: "md", height: 34, radius: 8 },
  { size: "lg", height: 38, radius: 8 },
] as const;

function ControlsFigure() {
  return (
    <Figure caption="Button heights and their two radius tiers.">
      <div className="flex flex-wrap items-end justify-around gap-6">
        {controlSizes.map((control) => (
          <div key={control.size} className="flex flex-col items-center gap-2">
            <Button size={control.size} variant="outline" tabIndex={-1}>
              {control.size}
            </Button>
            <Label>
              {control.height}px · r{control.radius}
            </Label>
          </div>
        ))}
      </div>
    </Figure>
  );
}

/* Elevation -------------------------------------------------------------------------------- */

const elevations = [
  { name: "shadow-border", className: "shadow-border bg-surface rounded-xl" },
  { name: "shadow-overlay-subtle", className: "shadow-overlay-subtle bg-surface-raised rounded-[7px]" },
  { name: "shadow-overlay", className: "shadow-overlay bg-surface-raised rounded-xl" },
];

function ElevationFigure() {
  return (
    <Figure caption="Depth from shadows, not borders. In dark mode the shadows give way to faint rings.">
      <div className="grid grid-cols-3 gap-6 py-2">
        {elevations.map((elevation) => (
          <div key={elevation.name} className="flex flex-col items-center gap-3">
            <div className={cn("h-20 w-full", elevation.className)} />
            <Label className="text-center">{elevation.name}</Label>
          </div>
        ))}
      </div>
    </Figure>
  );
}

/* Motion durations ------------------------------------------------------------------------- */

const durations = [
  { name: "fast", ms: 150, className: "duration-(--duration-fast)" },
  { name: "base", ms: 200, className: "duration-(--duration-base)" },
  { name: "slow", ms: 300, className: "duration-(--duration-slow)" },
  { name: "slower", ms: 450, className: "duration-(--duration-slower)" },
];

function MotionFigure() {
  return (
    <Figure caption="The four duration tokens on the same distance. Hover to play; reduced motion collapses them to 1ms.">
      <div className="group flex flex-col gap-3">
        {durations.map((duration) => (
          <div key={duration.name} className="flex items-center gap-4">
            <Label className="w-24 shrink-0">
              {duration.name} {duration.ms}ms
            </Label>
            <div className="relative h-3 flex-1 rounded-full bg-muted">
              <div
                className={cn(
                  "absolute inset-0 ease-out transition-[translate]",
                  "group-hover:translate-x-[calc(100%-0.75rem)]",
                  duration.className,
                )}
              >
                <div className="size-3 rounded-full bg-foreground" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </Figure>
  );
}

const figures = {
  blueprints: BlueprintGrid,
  "loader-anatomy": LoaderAnatomy,
  "data-table": () => <DataTableAnatomy drawing={dataTableDrawing} />,
  type: TypeFigure,
  radii: RadiiFigure,
  controls: ControlsFigure,
  elevation: ElevationFigure,
  motion: MotionFigure,
};

export function DesignFigure({ name }: { name: keyof typeof figures }) {
  const Component = figures[name];
  return <Component />;
}
