import {
  MatrixLoader,
  matrixLoaderGrids,
  type MatrixLoaderGrid,
  type MatrixLoaderPalette,
  type MatrixLoaderSize,
} from "@/registry/ui/matrix-loader/matrix-loader";
import { bool, defineEntry, select, withDisabledOptions, withIcons } from "../schema";
import { MATRIX_GRID_ICONS, MATRIX_PALETTE_ICONS, MATRIX_PATTERN_ICONS, MATRIX_SHAPE_ICONS } from "../setting-icons";

const PATTERNS = [
  "scan",
  "hash",
  "attention",
  "backprop",
  "beacon",
  "compile",
  "drift",
  "gradient-descent",
  "helix",
  "vector-index",
] as const;

const GRIDS = ["3×3", "4×4", "5×5", "6×6", "7×7", "8×8"] as const;
const PALETTES = ["ink", "ember", "ring", "sodium", "nebula"] as const satisfies readonly MatrixLoaderPalette[];

export const matrixLoaderEntry = defineEntry({
  slug: "matrix-loader",
  name: "Matrix Loader",
  controls: {
    variant: withIcons(select(PATTERNS, "scan", "Pattern"), MATRIX_PATTERN_ICONS),
    // Each size draws only the grids that fit it on whole device pixels on this screen; the
    // rest are disabled.
    grid: withDisabledOptions(withIcons(select(GRIDS, "4×4", "Grid"), MATRIX_GRID_ICONS), (values) => {
      const drawn = matrixLoaderGrids(values.size as MatrixLoaderSize, window.devicePixelRatio || 1, values.gaps !== false);
      return GRIDS.filter((grid) => !drawn.includes(Number(grid.charAt(0)) as MatrixLoaderGrid));
    }),
    shape: withIcons(select(["square", "dot"], "square", "Shape"), MATRIX_SHAPE_ICONS),
    palette: withIcons(select(PALETTES, "ink", "Palette"), MATRIX_PALETTE_ICONS),
    gaps: bool(true, "Gaps"),
    size: select(["sm", "md", "lg"], "sm", "Size"),
  },
  render({ variant, grid, shape, palette, gaps, size }) {
    return (
      <MatrixLoader
        variant={variant}
        grid={Number(grid.charAt(0)) as MatrixLoaderGrid}
        shape={shape}
        palette={palette}
        gaps={gaps}
        size={size}
        label="Loading"
      />
    );
  },
});
