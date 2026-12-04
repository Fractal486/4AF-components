import { cva, type VariantProps } from "class-variance-authority";

export const fieldWrapperVariants = cva("block w-full min-w-0");
export const fieldDescriptionVariants = cva("mt-1.5 block text-xs leading-relaxed text-muted-foreground");
export const inputCountVariants = cva(
  "text-xs text-muted-foreground tabular-nums data-[state=near]:text-warning-700 dark:data-[state=near]:text-warning-400 data-[state=limit]:text-destructive",
);

/**
 * Input keeps its versions in a sibling CVA file so the component stays focused on
 * Base UI's native input behaviour. `plain` is useful when the surrounding field
 * already provides the surface; the default is the standalone field treatment.
 */
export const inputVariants = cva(
  [
    // Height, radius, padding and type come from `size`.
    "flex w-full min-w-0 bg-transparent py-1",
    "text-foreground placeholder:text-muted-foreground data-[file-empty]:text-muted-foreground",
    // A leading icon is absolutely positioned over the field, so the text has to step
    // aside for it: the icon's own inset (12px) plus its 16px box plus an 8px gap.
    "data-[icon-start]:ps-9",
    // A trailing action sits at a 5px inset; the text stops 8px short of it. Input sets
    // `--input-action-width` from the measured action; 24px (an icon button) covers the
    // first paint and environments without ResizeObserver.
    "data-[action-end]:pe-[calc(var(--input-action-width,24px)+13px)]",
    "outline-none",
    // The slow token, well behind a button's hover: the focus border and ring are a state
    // settling in, not a response that has to keep up with the cursor.
    "transition-[border-color,box-shadow,color,opacity] duration-(--duration-slow) ease-out",
    "disabled:cursor-not-allowed disabled:opacity-50",
    // Invalid mirrors the `accent` focus treatment in destructive red, persisting whether
    // or not the field is focused. The red border is shared by every variant (on
    // `underline` it colours the single bottom border); the 3px ring is added only to the
    // boxed `default` variant below.
    // Native user-invalid waits for interaction or submission. Base UI Field owns
    // data-invalid. Error styling must win over hover and focus-within treatments.
    "[&:is([aria-invalid=true],[data-invalid],:user-invalid)]:border-destructive!",
    // File inputs lay out the button and filename on one baseline. Let the button fill the
    // inner height and center its text; a fixed 28px button overflows the padded 24px box.
    "[&[type=file]]:py-0 file:me-3 file:inline-flex file:h-full file:items-center file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
    "selection:bg-primary selection:text-primary-foreground",
  ],
  {
    variants: {
      /**
       * The field's height, matching Button and Select at the same size: `md` 34px with an 8px
       * radius, `sm` 30px with a 6px radius. The leading icon, trailing action and text insets
       * scale with it; see the compounds below.
       */
      size: {
        sm: "h-[30px] rounded-[6px] px-2.5 text-xs file:text-xs",
        md: "h-[34px] rounded-[8px] px-3 text-sm",
      },
      // Structure: how the field is bordered. Focus *colour* is a separate axis
      // (`tone`) so either border shape can wear either focus colour.
      variant: {
        // Border tokens (not fixed greys), so rest/hover/focus match the Select trigger
        // exactly and follow the theme: `border` at rest, `border-strong` on hover.
        default: "border border-border hover:border-border-strong",
        plain: "border-0 shadow-none hover:border-0 focus:border-0 focus:shadow-none hover:bg-transparent",
        // `px-0` pulls the leading icon flush to the edge as well, so the text only has
        // to clear the 16px glyph plus the same 8px gap.
        underline:
          "rounded-none border-0 border-b border-b-border px-0 shadow-none hover:border-b-border-strong data-[icon-start]:ps-6 data-[action-end]:pe-[calc(var(--input-action-width,24px)+8px)]",
      },
      // The focus colour. `neutral` is a grey ring that stands apart from the accent;
      // `accent` uses the `--ring` token, so it matches every other focusable control
      // in the app and follows the theme.
      tone: {
        neutral: "",
        accent: "",
      },
    },
    compoundVariants: [
      {
        // `sm` on a boxed field: a 14px icon at the field's 10px padding plus the 8px gap, and
        // a 24px action at a 3px inset (centred in 30px) plus the same 8px.
        variant: ["default", "plain"],
        size: "sm",
        class: "data-[icon-start]:ps-8 data-[action-end]:pe-[calc(var(--input-action-width,24px)+11px)]",
      },
      {
        // `sm` underline: no padding to clear, only the 14px glyph and its gap.
        variant: "underline",
        size: "sm",
        class: "data-[icon-start]:ps-[22px]",
      },
      {
        // The invalid ring, boxed variant only — matches `accent`'s 3px ring but red.
        // `shadow-none` clears the neutral tone's grey focus shadow so only the red reads.
        variant: "default",
        class: "[&:is([aria-invalid=true],[data-invalid],:user-invalid)]:ring-[3px]! [&:is([aria-invalid=true],[data-invalid],:user-invalid)]:ring-destructive/25! [&:is([aria-invalid=true],[data-invalid],:user-invalid)]:shadow-none!",
      },
      {
        // Rest/hover borders match the Select (tokens above). The *focus* border stays a
        // lighter grey than its ring so the thin border and the thick ring read as two tones
        // instead of merging — matching it to `border-strong` blends it into the ring.
        variant: "default",
        tone: "neutral",
        class: [
          "focus:border-[oklch(0.719_0_0)] focus:shadow-[0_0_0_3px_oklch(0.390_0_0_/_0.502)]",
          // With a trailing action, focus on that button still reads as the field's focus.
          "group-focus-within/input:border-[oklch(0.719_0_0)] group-focus-within/input:shadow-[0_0_0_3px_oklch(0.390_0_0_/_0.502)]",
        ],
      },
      {
        variant: "default",
        tone: "accent",
        class: [
          "focus:border-ring focus:ring-[3px] focus:ring-ring/25",
          "group-focus-within/input:border-ring group-focus-within/input:ring-[3px] group-focus-within/input:ring-ring/25",
        ],
      },
      {
        variant: "underline",
        tone: "neutral",
        class: "focus:border-b-[oklch(0.719_0_0)] group-focus-within/input:border-b-[oklch(0.719_0_0)]",
      },
      { variant: "underline", tone: "accent", class: "focus:border-b-ring group-focus-within/input:border-b-ring" },
    ],
    defaultVariants: { size: "md", variant: "default", tone: "neutral" },
  },
);

export type InputVariants = VariantProps<typeof inputVariants>;
