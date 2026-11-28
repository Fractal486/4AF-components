"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/registry/lib/cn";

/** How far the contents travel inside the frame at the screen's edge, in px. */
const TRAVEL = 6;
/** The contents' scale, enough that the travel never shows their edges. */
export const FLOATING_FRAME_SCALE = 1.035;
const SCALE = FLOATING_FRAME_SCALE;
/** How quickly the contents catch up with the pointer, per 60fps frame (0–1). */
const FOLLOW = 0.08;

/**
 * The landing page's component card: a floating frame with four corner marks, whose contents
 * drift a little inside it as the pointer moves anywhere on the page, away from the pointer
 * like a window onto something further back. Fine pointers only, and still in reduced motion.
 */
export function FloatingFrame({ children, className }: { children: ReactNode; className?: string }) {
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = content.current;
    if (!el) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let frame = 0;
    let last = 0;

    const apply = () => {
      el.style.transform = `translate3d(${current.x * -TRAVEL}px, ${current.y * -TRAVEL}px, 0) scale(${SCALE})`;
    };
    const step = (now: number) => {
      const elapsed = last ? Math.min(now - last, 64) : 16.7;
      last = now;
      const ease = 1 - Math.pow(1 - FOLLOW, elapsed / 16.7);
      current.x += (target.x - current.x) * ease;
      current.y += (target.y - current.y) * ease;
      apply();
      if (Math.abs(target.x - current.x) + Math.abs(target.y - current.y) > 0.001) {
        frame = requestAnimationFrame(step);
      } else {
        frame = 0;
        last = 0;
      }
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };
    // -1 to 1 across the screen, 0 at its centre.
    const onMove = (event: PointerEvent) => {
      target = {
        x: (event.clientX / window.innerWidth) * 2 - 1,
        y: (event.clientY / window.innerHeight) * 2 - 1,
      };
      wake();
    };
    const onLeave = () => {
      target = { x: 0, y: 0 };
      wake();
    };

    apply();
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      className={cn(
        "relative isolate overflow-hidden",
        "shadow-[0_2px_4px_-1px_oklch(0_0_0/0.35),0_12px_24px_-8px_oklch(0_0_0/0.45),0_40px_80px_-24px_oklch(0_0_0/0.6)]",
        className,
      )}
    >
      <div ref={content} className="h-full" style={{ transform: `scale(${SCALE})` }}>
        {children}
      </div>
      {/* The four corner marks, set in from the frame's corners. */}
      <span aria-hidden className="pointer-events-none absolute inset-3 z-10">
        <span className="absolute top-0 left-0 size-3 border-t-[1px] border-l-[1px] border-white/45" />
        <span className="absolute top-0 right-0 size-3 border-t-[1px] border-r-[1px] border-white/45" />
        <span className="absolute bottom-0 left-0 size-3 border-b-[1px] border-l-[1px] border-white/45" />
        <span className="absolute right-0 bottom-0 size-3 border-r-[1px] border-b-[1px] border-white/45" />
      </span>
    </div>
  );
}
