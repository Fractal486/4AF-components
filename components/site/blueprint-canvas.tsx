"use client";

import { Maximize, Minus, Plus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/registry/lib/reduced-motion";
import { Button } from "@/registry/ui/button/button";
import { loadBlueprint } from "./blueprint-card";

type Point = { x: number; y: number };
type Item = { blueprint: string; href: string; title: string };
const columns = 8, cellWidth = 208, cellHeight = 160, gap = 16;
const worldWidth = columns * (cellWidth + gap) - gap;
const maxScale = 3;

type Selection =
  | { blueprint: string; phase: "hover" }
  | { blueprint: string; phase: "moving" | "settled"; sequence: number };

function BlueprintTile({ blueprint, title, selection, onHover }: Item & {
  selection?: Selection;
  onHover: (blueprint: string, entered: boolean) => void;
}) {
  const [assets, setAssets] = useState<{ poster: string; original: Blob }>();
  const image = useRef<HTMLImageElement>(null);

  useEffect(() => {
    let cancelled = false;
    let poster: string | undefined;
    void loadBlueprint(blueprint).then(source => {
      if (cancelled) return;
      const options = { type: "image/svg+xml" };
      // Use the drawing's authored reduced-motion frame for the resting canvas.
      const staticSource = source.replaceAll("@media (prefers-reduced-motion: no-preference)", "@media not all")
        .replaceAll("@media (prefers-reduced-motion: reduce)", "@media all");
      poster = URL.createObjectURL(new Blob([staticSource], options));
      setAssets({ poster, original: new Blob([source], options) });
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (poster) URL.revokeObjectURL(poster);
    };
  }, [blueprint]);

  const playback = selection?.phase === "settled" ? selection.sequence : selection?.phase === "hover";
  useLayoutEffect(() => {
    if (!assets || !image.current) return;
    if (!playback) {
      image.current.src = assets.poster;
      return;
    }
    const url = URL.createObjectURL(assets.original);
    image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [assets, playback]);

  return (
    <button type="button" aria-label={`Zoom into ${title}`} data-blueprint={blueprint}
      onPointerEnter={event => {
        if (event.pointerType !== "touch" && !event.buttons) onHover(blueprint, true);
      }}
      onPointerLeave={() => onHover(blueprint, false)} onPointerCancel={() => onHover(blueprint, false)}
      className="group/blueprint flex h-full w-full cursor-crosshair flex-col items-start text-left text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring group-data-dragging/canvas:cursor-grabbing">
      {assets ? (
        // Blob URLs already contain the SVG at its native resolution.
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={image} alt="" draggable={false} width={208} height={130}
          className="pointer-events-none aspect-[8/5] w-full object-contain opacity-80 contrast-[1.06] invert hue-rotate-180 mix-blend-multiply transition-opacity duration-(--duration-fast) group-hover/blueprint:opacity-100 group-focus-visible/blueprint:opacity-100 dark:invert-0 dark:hue-rotate-0 dark:mix-blend-screen" />
      ) : (
        <span aria-hidden="true" className="aspect-[8/5] w-full border border-foreground/[0.08]" />
      )}
      <span className="mt-1.5 block text-xs">{title}</span>
    </button>
  );
}

function gesture(points: Map<number, Point>) {
  const [a, b] = Array.from(points.values());
  if (!a) return null;
  return b
    ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
    : { ...a, distance: 0 };
}

export function BlueprintCanvas({ items }: { items: Item[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const controls = useRef<(factor: number | "fit") => void>(() => {});
  const [selection, setSelection] = useState<Selection>();
  const [percent, setPercent] = useState<number>();
  const worldHeight = Math.ceil(items.length / columns) * (cellHeight + gap) - gap;
  const initialWidth = `min(100cqw, ${worldWidth}px)`;

  function onHover(blueprint: string, entered: boolean) {
    setSelection(current => {
      if (current?.phase === "moving") return current;
      if (entered) return current?.blueprint === blueprint ? current : { blueprint, phase: "hover" };
      return current?.phase === "hover" && current.blueprint === blueprint ? undefined : current;
    });
  }

  useLayoutEffect(() => {
    const view = viewport.current!, sheet = surface.current!;
    const controller = new AbortController();
    const { signal } = controller;
    let scale = 1, fitted = true, moved = false;
    let flight = 0;
    let sequence = 0;
    const stopFlight = () => {
      cancelAnimationFrame(flight);
      setSelection(current => current?.phase === "hover" ? current : undefined);
    };
    const points = new Map<number, Point>();
    let start: Point = { x: 0, y: 0 };

    function fitScale() {
      return Math.min(view.getBoundingClientRect().width / worldWidth, 1);
    }
    function changeScale(next: number, from: Point, to = from) {
      const before = sheet.getBoundingClientRect();
      const x = (from.x - before.left) / scale, y = (from.y - before.top) / scale;
      scale = Math.min(maxScale, Math.max(fitScale(), next));
      // Extend the scroll range as we zoom so edge cards can reach the center.
      const room = Math.max(0, scale - fitScale());
      const gutterX = Math.min(view.clientWidth / 2, worldWidth * room);
      const gutterY = Math.min(view.clientHeight / 2, worldHeight * room);
      sheet.parentElement!.style.padding = `${gutterY}px ${gutterX}px`;
      sheet.style.width = `${worldWidth * scale}px`;
      sheet.style.height = `${worldHeight * scale}px`;
      sheet.style.setProperty("--blueprint-scale", String(scale));
      const after = sheet.getBoundingClientRect();
      if (scale === fitScale()) view.scrollTo(0, 0);
      else view.scrollBy(after.left + x * scale - to.x, after.top + y * scale - to.y);
      setPercent(Math.round(scale * 100));
      fitted = scale === fitScale();
    }
    controls.current = factor => {
      stopFlight();
      const r = view.getBoundingClientRect();
      changeScale(factor === "fit" ? fitScale() : scale * factor, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    };
    const observer = new ResizeObserver(() => {
      if (fitted || scale < fitScale()) controls.current("fit");
    });
    observer.observe(view);
    controls.current("fit");

    view.addEventListener("wheel", e => {
      stopFlight();
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view.clientHeight : 1;
      changeScale(scale * Math.exp(-e.deltaY * unit * 0.0025), { x: e.clientX, y: e.clientY });
    }, { passive: false, signal });
    view.addEventListener("pointerdown", e => {
      stopFlight();
      if (e.button !== 0 || points.size >= 2) return;
      const point = { x: e.clientX, y: e.clientY };
      if (!points.size) { start = point; moved = false; }
      points.set(e.pointerId, point);
      if (points.size === 2) {
        moved = true;
        for (const id of points.keys()) view.setPointerCapture(id);
      }
    }, { signal });
    view.addEventListener("pointermove", e => {
      if (!points.has(e.pointerId)) return;
      const before = gesture(points)!;
      const point = { x: e.clientX, y: e.clientY };
      if (!moved && Math.hypot(point.x - start.x, point.y - start.y) < 4) return;
      moved = true;
      view.setPointerCapture(e.pointerId);
      view.dataset.dragging = "";
      points.set(e.pointerId, point);
      const after = gesture(points)!;
      if (before.distance && after.distance) changeScale(scale * after.distance / before.distance, before, after);
      else view.scrollBy(before.x - after.x, before.y - after.y);
    }, { signal });
    function finish(e: PointerEvent) {
      points.delete(e.pointerId);
      if (!points.size) delete view.dataset.dragging;
    }
    window.addEventListener("pointerup", finish, { signal });
    window.addEventListener("pointercancel", finish, { signal });
    view.addEventListener("click", e => {
      if (moved && e.detail) { e.preventDefault(); e.stopPropagation(); return; }
      const card = e.target instanceof Element && e.target.closest("button");
      const blueprint = card && card.dataset.blueprint;
      if (!card || !blueprint) return;
      stopFlight();
      const rect = view.getBoundingClientRect();
      const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      const cardCenter = () => {
        const bounds = card.getBoundingClientRect();
        return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
      };
      const origin = cardCenter(), initialScale = scale;
      const target = Math.min(maxScale, rect.width / (cellWidth + 2 * gap), rect.height / (cellHeight + 2 * gap));
      const duration = prefersReducedMotion() ? 0 : 450;
      const selected = { blueprint, sequence: ++sequence };
      setSelection({ ...selected, phase: "moving" });
      const started = performance.now();
      function frame(now: number) {
        const t = duration ? Math.min(1, (now - started) / duration) : 1;
        const progress = 1 - (1 - t) ** 3;
        changeScale(initialScale + (target - initialScale) * progress, cardCenter(), {
          x: origin.x + (center.x - origin.x) * progress,
          y: origin.y + (center.y - origin.y) * progress,
        });
        if (t < 1) flight = requestAnimationFrame(frame);
        else setSelection({ ...selected, phase: "settled" });
      }
      frame(started);
    }, { capture: true, signal });
    view.addEventListener("keydown", e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") controls.current(1.5);
      else if (e.key === "-") controls.current(1 / 1.5);
      else if (e.key === "0") controls.current("fit");
      else if (e.key.startsWith("Arrow")) {
        stopFlight();
        view.scrollBy(e.key === "ArrowRight" ? 64 : e.key === "ArrowLeft" ? -64 : 0,
          e.key === "ArrowDown" ? 64 : e.key === "ArrowUp" ? -64 : 0);
      } else return;
      e.preventDefault();
    }, { signal });
    return () => { cancelAnimationFrame(flight); observer.disconnect(); controller.abort(); };
  }, [worldHeight]);

  return (
    <div className="not-prose my-6">
      <div ref={viewport} role="region" aria-label="Component blueprint canvas" tabIndex={0}
        style={{ aspectRatio: `${worldWidth} / ${worldHeight}` }}
        className="group/canvas relative w-full cursor-grab touch-none select-none overflow-hidden bg-background outline-none [container-type:size] focus-visible:ring-2 focus-visible:ring-ring data-dragging:cursor-grabbing">
        <div className="absolute left-0 top-0 flex min-h-full w-max min-w-full">
          <div ref={surface} className="relative m-auto shrink-0 overflow-clip" style={{ width: initialWidth, aspectRatio: `${worldWidth} / ${worldHeight}` }}>
            <ul aria-label="Component blueprints" className="absolute left-0 top-0 m-0 grid origin-top-left list-none bg-background"
              style={{ width: worldWidth, padding: 0, gap, gridTemplateColumns: `repeat(${columns}, ${cellWidth}px)`, gridAutoRows: cellHeight, transform: `scale(var(--blueprint-scale, calc(${initialWidth} / ${worldWidth}px)))` }}>
              {items.map(item => (
                <li key={item.href}><BlueprintTile {...item} onHover={onHover} selection={selection?.blueprint === item.blueprint ? selection : undefined} /></li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="mt-1 flex items-center justify-end gap-1">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => controls.current(1 / 1.5)}><Minus /></Button>
        <span className="min-w-10 text-center font-mono text-xs tabular-nums text-muted-foreground">{percent === undefined ? "—" : `${percent}%`}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => controls.current(1.5)}><Plus /></Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Fit all blueprints" title="Fit all blueprints" onClick={() => controls.current("fit")}><Maximize /></Button>
      </div>
    </div>
  );
}
