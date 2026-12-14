"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** The playground toolbar's corner, where a demo can add a control of its own. */
export const DemoToolbarContext = createContext<HTMLElement | null>(null);

/**
 * Renders into the playground toolbar while staying in the demo's React tree, so the
 * control can use the demo's own context. Outside the playground it renders nothing.
 */
export function DemoToolbarAction({ children }: { children: ReactNode }) {
  const slot = useContext(DemoToolbarContext);
  return slot ? createPortal(children, slot) : null;
}
