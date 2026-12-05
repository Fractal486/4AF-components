"use client";

import { useEffect, useMemo, useRef } from "react";
import { mount } from "../../scripts/anatomy/data-table.live.mjs";
import { Figure } from "./figure";

type Drawing = typeof import("../../content/anatomy/data-table.json");

export function DataTableAnatomy({ drawing }: { drawing: Drawing }) {
  const root = useRef<HTMLDivElement>(null);
  const html = useMemo(() => ({ __html: drawing.markup }), [drawing.markup]);

  useEffect(() => {
    const container = root.current;
    if (!container) return;
    const dispose = mount(container, drawing.model);
    const svg = container.querySelector("svg")!;
    const main = container.closest("main");
    const mobileSidebar = window.matchMedia("(width < 64rem)");
    const { x, y, width, height } = svg.viewBox.baseVal;
    const labels = Array.from(svg.querySelectorAll<SVGTextElement>(".callout text"));
    function fitLabels() {
      const bounds = svg.getBoundingClientRect();
      if (!bounds.width) return;
      if (mobileSidebar.matches) {
        const art = svg.querySelector<SVGGElement>("[data-proof]")!.getBBox();
        const left = Math.min(x, art.x) - 2;
        const right = Math.max(x + width, art.x + art.width) + 2;
        svg.setAttribute("viewBox", `${left} ${y} ${right - left} ${height}`);
        return;
      }
      const gutter = Math.max(0, bounds.left - (main?.getBoundingClientRect().left ?? 0) - 6);
      const overhang = x - Math.min(...labels.map(label => label.getBBox().x));
      // Extend the viewBox only enough to fit the labels inside the available gutter.
      const inset = Math.max(0, (overhang * bounds.width - gutter * width) / (bounds.width + gutter));
      svg.setAttribute("viewBox", `${x - inset} ${y} ${width + inset} ${height}`);
    }
    fitLabels();
    const observer = new ResizeObserver(fitLabels);
    observer.observe(container);
    if (main) observer.observe(main);
    window.addEventListener("resize", fitLabels);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fitLabels);
      svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
      dispose();
    };
  }, [drawing.model]);

  return (
    <Figure className="engineering-anatomy">
      <style>{drawing.css}</style>
      <div
        ref={root}
        className="data-table-anatomy iso"
        role="group"
        aria-label="Data table anatomy. Four layers show the scroll viewport, body and totals, pinned header and columns, and toolbar with pagination."
        dangerouslySetInnerHTML={html}
      />
    </Figure>
  );
}
