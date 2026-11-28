"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import "./pixel-highlight.css";

/** One square of the fill, in px: three of them make a 16px-tall band. */
const PX = 16 / 3;
/** How near the pointer has to come (px) for the fill to start, before it's actually over the text. */
const NEAR_PX = 8;
/** The fill's inset from the label's top and bottom, so a 24px line holds a 16px band. */
const INSET = 4;

/**
 * selfsimilar.dev's name hover, ported from its PixelHighlight: a band of small squares behind
 * the text, which appear one by one in a fixed scattered order (each with its own delay, up to
 * 0.14s) as the pointer comes near, and vanish the same way as it leaves. The text turns the
 * page's colour over them. Unlike the original's one 16px band, the fill covers every line of a
 * wrapped label. `active` forces it on, for keyboard focus.
 */
export function PixelHighlight({ children, active = false }: { children: ReactNode; active?: boolean }) {
  const root = useRef<HTMLSpanElement>(null);

  // The fill also starts when the pointer is within NEAR_PX of the text, not only over it.
  useEffect(() => {
    const el = root.current;
    if (!el || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const check = () => {
      frame = 0;
      if (!last) return;
      const box = el.getBoundingClientRect();
      const distance = Math.hypot(
        Math.max(box.left - last.clientX, 0, last.clientX - box.right),
        Math.max(box.top - last.clientY, 0, last.clientY - box.bottom),
      );
      const near = distance < NEAR_PX;
      if (near === el.classList.contains("is-near")) return;
      el.classList.toggle("is-near", near);
    };
    const onMove = (event: PointerEvent) => {
      last = event;
      if (!frame) frame = requestAnimationFrame(check);
    };
    const onLeave = () => el.classList.remove("is-near");
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <span ref={root} className="pixel-link" data-active={active || undefined}>
      <span className="pixel-link-label">
        <PixelFill />
        {children}
      </span>
    </span>
  );
}

function PixelFill() {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const measure = () => {
      const { width, height } = parent.getBoundingClientRect();
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, []);

  const { width, height } = size;
  const columns = Math.max(0, Math.floor(width / PX));
  const rows = Math.max(3, Math.round((height - 2 * INSET) / PX));
  return (
    <span ref={ref} className="pixel-link-fill" aria-hidden style={{ top: INSET, bottom: INSET }}>
      {Array.from({ length: rows * columns }, (_, i) => {
        const column = i % columns;
        const row = Math.floor(i / columns);
        // A fixed pseudo-random delay per square, so the order is scattered but the same each time.
        const noise = 1e4 * Math.sin(9999 * (12 * column + row));
        const delay = (noise - Math.floor(noise)) * 0.14;
        return (
          <span
            key={i}
            className="pixel-link-px"
            style={
              {
                left: `${column * PX}px`,
                width: `${(column === columns - 1 ? width - column * PX : PX) + 0.5}px`,
                height: `${PX + 0.5}px`,
                top: `${row * PX}px`,
                "--px-delay": `${delay}s`,
              } as CSSProperties
            }
          />
        );
      })}
    </span>
  );
}
