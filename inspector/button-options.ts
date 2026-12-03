/**
 * The Button family's demo options, in one order, so every button-like demo lists the same
 * variants and sizes the same way. A demo offers everything its component supports and
 * starts on outline-ghost wherever it is available.
 */

/** Every Button variant. */
export const BUTTON_VARIANTS = ["primary", "outline", "outline-ghost", "ghost", "plain", "destructive", "link"] as const;

/**
 * Every Button variant but `link`, for controls built on Button. `link` is inline text; a
 * toggle, a joined group, or a status glyph has nothing to sit in.
 */
export const CONTROL_VARIANTS = ["primary", "outline", "outline-ghost", "ghost", "plain", "destructive"] as const;

/** The text-button sizes: 24, 30, 34, and 38px tall. */
export const TEXT_SIZES = ["xs", "sm", "md", "lg"] as const;

/** The square icon-button sizes, matching the text sizes' heights. */
export const ICON_SIZES = ["icon-xs", "icon-sm", "icon", "icon-lg"] as const;

/** Morph's label effects, for every demo whose label changes between states. */
export const LABEL_EFFECTS = ["swap", "characters", "blur"] as const;

export type LabelEffect = (typeof LABEL_EFFECTS)[number];
export type ControlVariant = (typeof CONTROL_VARIANTS)[number];
export type TextSize = (typeof TEXT_SIZES)[number];
