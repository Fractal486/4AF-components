import { cva, type VariantProps } from "class-variance-authority";

/**
 * The matrix is a square grid of dots in a box of fixed size: `size` sets the box, and the
 * component sets the grid count and its device-pixel dot, gap, and margin (`--matrix-n`,
 * `--matrix-dot`, `--matrix-gap`, `--matrix-pad`), so the loader never changes its footprint.
 */
export const matrixLoaderVariants = cva(
  [
    "relative isolate grid size-(--matrix-size) p-(--matrix-pad) content-start justify-start gap-(--matrix-gap) select-none",
    "grid-cols-[repeat(var(--matrix-n),var(--matrix-dot))] grid-rows-[repeat(var(--matrix-n),var(--matrix-dot))]",
    "[&>i]:block [&>i]:size-full [&>i]:animate-matrix-pulse",
    "[&>i]:bg-[var(--matrix-active)]",
  ],
  {
    variants: {
      size: {
        sm: "[--matrix-size:14px]",
        md: "[--matrix-size:18px]",
        lg: "[--matrix-size:25px]",
      },
      shape: {
        square: "",
        dot: "[&>i]:rounded-full [&_b]:rounded-full",
      },
      /**
       * A colored palette's dots are white, faded by the pattern, over faint white resting dots;
       * the component's ramp filter turns that brightness into the palette's color.
       */
      colored: {
        false: "",
        true: "[--matrix-rest:rgb(255_255_255/0.1)]",
      },
    },
    defaultVariants: {
      size: "sm",
      shape: "square",
      colored: false,
    },
  },
);

/** The resting dots: the same grid laid under the animated one, every dot its rest color. */
export const matrixLoaderRestVariants = cva(
  [
    "pointer-events-none absolute inset-0 -z-10 grid p-(--matrix-pad) content-start justify-start gap-(--matrix-gap)",
    "grid-cols-[repeat(var(--matrix-n),var(--matrix-dot))] grid-rows-[repeat(var(--matrix-n),var(--matrix-dot))]",
    "[&>b]:block [&>b]:size-full [&>b]:bg-(--matrix-rest)",
  ],
);

export type MatrixLoaderVariants = VariantProps<typeof matrixLoaderVariants>;
