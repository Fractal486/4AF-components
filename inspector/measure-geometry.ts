export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Point = [number, number];

/** The backdrops of Dialog, Alert Dialog, and Sheet, which cover the whole page. */
export const MODAL_BACKDROP = '[data-slot$="-backdrop"], [data-slot="sheet-overlay"]';
/** Those, and the invisible one a modal Select or Menu lays over the page while open. */
export const BACKDROP = `${MODAL_BACKDROP}, [data-base-ui-inert]`;

export function hasPaint(style: CSSStyleDeclaration) {
  if (style.backgroundImage !== "none" || alphaOf(style.backgroundColor) > 0) return true;
  for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
    if (style[`border${side}Style`] !== "none" && parseFloat(style[`border${side}Width`]) > 0 && alphaOf(style[`border${side}Color`]) > 0) {
      return true;
    }
  }
  // `shadow-border` paints the edge as a shadow; an unset Tailwind shadow is all-transparent.
  if (style.boxShadow && style.boxShadow !== "none") {
    const colors = style.boxShadow.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)/g) ?? [];
    return colors.some((color) => alphaOf(color) > 0);
  }
  return false;
}

function alphaOf(color: string) {
  if (!color || color === "transparent") return 0;
  const slash = color.match(/\/\s*([\d.]+)(%?)\s*\)$/);
  if (slash?.[1]) return parseFloat(slash[1]) / (slash[2] ? 100 : 1);
  const legacy = color.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)$/);
  if (legacy?.[1]) return parseFloat(legacy[1]);
  return 1;
}

/** The shared area of two rects, or null when they don't overlap. */
export function intersection(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

export function contains(rect: Rect, [x, y]: Point) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}
