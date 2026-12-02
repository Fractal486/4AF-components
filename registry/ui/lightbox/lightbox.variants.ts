import { cva } from "class-variance-authority";

// The photo as it sits on the page: a button that is only the image, with a hairline outline so
// light photos keep an edge on light pages. With several photos it is a frame around a strip of
// them, sized by the first photo's shape, 20rem wide unless the caller sets a width.
export const lightboxTriggerVariants = cva(
  "group/lightbox relative inline-block max-w-full rounded-md p-0 align-top outline-none",
  {
    variants: {
      multiple: {
        false: [
          "cursor-zoom-in",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          // Focus that a key moved here as a side effect shows no ring (`quietFocus`).
          "data-quiet-focus:ring-0! data-quiet-focus:ring-offset-0!",
        ],
        true: [
          "w-80 overflow-hidden outline-1 -outline-offset-1 outline-foreground/10",
          "not-data-quiet-focus:has-[[data-slot=lightbox-slide]:focus-visible]:ring-2 has-[[data-slot=lightbox-slide]:focus-visible]:ring-ring",
          "has-[[data-slot=lightbox-slide]:focus-visible]:ring-offset-2 has-[[data-slot=lightbox-slide]:focus-visible]:ring-offset-background",
        ],
      },
    },
    defaultVariants: { multiple: false },
  },
);

export const lightboxImageVariants = cva("block max-w-full rounded-[inherit] select-none", {
  variants: {
    // A slide fills the frame and crops to it, as photos of other shapes share the first's.
    cover: {
      false: "h-auto outline-1 -outline-offset-1 outline-foreground/10",
      true: "size-full object-cover",
    },
  },
  defaultVariants: { cover: false },
});

// A row of photos, one per frame width, that scrolls and snaps between them by swipe,
// trackpad, or shift-wheel. No scrollbar: the dots show the position.
export const lightboxStripVariants = cva([
  "flex size-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-[inherit]",
  "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
]);

export const lightboxSlideVariants = cva(
  "block h-full w-full shrink-0 cursor-zoom-in snap-center snap-always p-0 outline-none",
);

// The page arrows appear while the photo is hovered or focused.
export const lightboxStepVariants = cva(
  [
    "absolute top-1/2 -translate-y-1/2 rounded-full bg-background/50 text-foreground shadow-border backdrop-blur-md hover:bg-background/70",
    "opacity-0 transition-[opacity] duration-(--duration-fast) ease-out",
    "group-hover/lightbox:opacity-100 group-focus-within/lightbox:opacity-100 focus-visible:opacity-100",
    // Shown while the full-screen view is up, so its arrows open from them and land back on them.
    "group-data-lightbox-open/lightbox:opacity-100",
    "group-data-quiet-focus/lightbox:ring-0! group-data-quiet-focus/lightbox:ring-offset-0!",
    // At either end the arrow that leads nowhere fades out rather than dimming, and fades back
    // in once there is somewhere to go.
    "disabled:opacity-0!",
  ],
  {
    variants: {
      side: { start: "left-2", end: "right-2" },
    },
  },
);

// The same dots on the page and full screen, along the photo's lower edge.
export const lightboxDotsVariants = cva("pointer-events-none flex justify-center gap-1.5", {
  variants: {
    placement: {
      page: "absolute inset-x-0 bottom-2",
      // A 1.25rem line in the bottom dock, below the photo.
      view: "h-5 items-center",
    },
  },
  defaultVariants: { placement: "page" },
});

// Lit by `--lightbox-dot` (0–1), which follows the strip's scroll position directly, so there
// is no transition to lag behind a drag.
export const lightboxDotVariants = cva([
  "size-1.5 rounded-full bg-white shadow-[0_0_2px_rgb(0_0_0/0.4)]",
  "[opacity:calc(0.5+0.5*var(--lightbox-dot,0))] [scale:calc(1+0.25*var(--lightbox-dot,0))]",
]);

export const lightboxPortalVariants = cva("fixed top-0 left-0 z-50");

export const lightboxBackdropVariants = cva([
  // Pressing it closes the lightbox, so it shows the zoom-out cursor.
  "fixed inset-0 z-40 cursor-zoom-out bg-black/80 backdrop-blur-sm",
  "opacity-100 transition-[opacity] duration-(--duration-slower) ease-out",
  // The exit eases gently, as Dialog's does, so the dark layer doesn't vanish in two frames.
  "data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-(--duration-slower) data-ending-style:ease-[ease-out]",
]);

// The full-screen view: a layer over the whole screen that holds the photo's frame and, beside
// it, the arrows and dots, so those can travel on their own while the frame zooms. It carries no
// transform, so everything fixed inside it places against the viewport. Base UI times the exit
// by this element's own transitions, so it runs one as long as the frame's zoom; 0.999 is
// invisible.
export const lightboxPopupVariants = cva([
  "group/lightbox-popup fixed inset-0 z-50 outline-none",
  "opacity-100 transition-[opacity] duration-(--duration-slower) data-ending-style:opacity-[0.999]",
]);

// Pressing the space around the photo closes the view, with the zoom-out cursor.
export const lightboxDismissVariants = cva("absolute inset-0 cursor-zoom-out outline-none");

// The photo's frame. Centred by `inset-0` and auto margins; `transform` is the zoom: on opening,
// the photo starts at the thumbnail's place and size (`--lightbox-from`, measured before it
// mounts) and grows into place. Closing shrinks it back into the thumbnail (`--lightbox-to`,
// measured as the exit starts, which also sets `data-return` on the view). Unlike other
// overlays, whose exits fade in place, the photo has a place on the page to return to. Without
// one (`data-fade`), it fades and blurs where it stands.
export const lightboxFrameVariants = cva([
  "fixed inset-0 m-auto size-fit rounded-md",
  // Opaque behind the photo: moving to another photo fades the new one in, and the page under
  // the backdrop (its frame and arrows) must not show through while it does.
  "bg-black",
  // With several photos the dots take the bottom 2.25rem; the photo centres in the space above.
  "group-data-multiple/lightbox-popup:bottom-[2.25rem]",
  // The thumbnail's hairline and the overlay's drop shadow. Both match the thumbnail at either
  // end of the zoom: the shadow fades out (the thumbnail has none), and the hairline stays 1px
  // on screen (`--lightbox-from-line`, `--lightbox-to-line`). A zoomed photo drops the hairline.
  "shadow-overlay-drop outline-1 -outline-offset-1 outline-foreground/10 group-data-zoomed/lightbox-popup:outline-transparent",
  // At rest the clip sits 3rem past the frame, enough for the drop shadow; a cropped
  // thumbnail's clip (`--lightbox-from-clip`, `--lightbox-to-clip`) eases to and from it, so the
  // crop opens over the whole zoom. (A clip that ended far outside the frame would reveal the
  // whole photo in the first fraction of it.) A zoomed photo reaches well past the viewport.
  // The corners (`--lightbox-from-radius`, `--lightbox-to-radius`) are the thumbnail's, scaled
  // up to cancel the zoom, so they stay its size throughout; the photo and its control inherit.
  "opacity-100 [clip-path:inset(-3rem_round_0px)] transition-[transform,opacity,filter,clip-path,border-radius,box-shadow,outline-width,outline-color] duration-(--duration-slower) ease-out",
  "group-data-zoomed/lightbox-popup:[clip-path:inset(-100vmax_round_0px)]",
  "group-data-starting-style/lightbox-popup:shadow-none group-data-starting-style/lightbox-popup:[outline-width:var(--lightbox-from-line,1px)]",
  "group-data-starting-style/lightbox-popup:[transform:var(--lightbox-from,scale(0.96))] group-data-starting-style/lightbox-popup:[clip-path:var(--lightbox-from-clip,inset(-3rem_round_0px))]",
  "group-data-starting-style/lightbox-popup:[border-radius:var(--lightbox-from-radius,var(--radius-md))]",
  "group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:shadow-none group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[outline-width:var(--lightbox-to-line,1px)]",
  "group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[transform:var(--lightbox-to)] group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[clip-path:var(--lightbox-to-clip,inset(-3rem_round_0px))]",
  "group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[border-radius:var(--lightbox-to-radius,var(--radius-md))]",
  "group-data-ending-style/lightbox-popup:group-data-fade/lightbox-popup:opacity-0 group-data-ending-style/lightbox-popup:group-data-fade/lightbox-popup:blur-[8px] group-data-ending-style/lightbox-popup:group-data-fade/lightbox-popup:duration-(--duration-base)",
  "motion-reduce:group-data-starting-style/lightbox-popup:transform-none motion-reduce:group-data-starting-style/lightbox-popup:[clip-path:inset(-3rem_round_0px)] motion-reduce:group-data-starting-style/lightbox-popup:opacity-0",
  "motion-reduce:group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:transform-none motion-reduce:group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[clip-path:inset(-3rem_round_0px)]",
  "motion-reduce:group-data-ending-style/lightbox-popup:opacity-0 motion-reduce:group-data-ending-style/lightbox-popup:blur-none",
]);

// The caption and its scrim fade in over the opening zoom and out over the closing one, on the
// zoom's own timing, so they arrive and leave with the photo rather than after or before it.
export const lightboxChromeVariants = cva([
  "opacity-100 transition-[opacity] duration-(--duration-slower) ease-out",
  "group-data-starting-style/lightbox-popup:opacity-0! group-data-ending-style/lightbox-popup:opacity-0!",
]);

// Over the photo's lower edge on a scrim, so it reads on any photo; presses pass through to
// the photo underneath.
export const lightboxCaptionVariants = cva([
  "pointer-events-none absolute inset-x-0 bottom-0 rounded-b-[inherit] bg-linear-to-t from-black/70 to-transparent",
  "px-4 pt-10 pb-3 text-sm text-pretty text-white",
  "group-data-zoomed/lightbox-popup:opacity-0",
]);

// Where the full-screen arrows and dots sit: fixed against the viewport, whatever the photo's
// shape. The arrows 1rem in from the sides, level with the photo area's middle (above the dots'
// 2.25rem); the dots centred 1rem up from the bottom. Zooming in on the photo slides them out
// past the viewport's edges, and zooming out brings them back.
export const lightboxDockVariants = cva(
  [
    // Timed like the frame's zoom, so the two move together.
    "pointer-events-none fixed transition-[translate,scale] duration-(--duration-slower) ease-out",
    // A drag pans the photo directly; the controls follow it the same way.
    "group-data-dragging/lightbox-popup:transition-none",
    "*:pointer-events-auto group-data-zoomed/lightbox-popup:*:pointer-events-none",
  ],
  {
    variants: {
      edge: {
        // Opening, each starts on its counterpart on the page (`--lightbox-from-dock-*`) and
        // travels out with the photo; closing, it travels back (`--lightbox-to-dock-*`).
        // Important, to beat the place the component sets inline.
        start: [
          "top-[calc(50%-1.125rem)] left-4 -translate-y-1/2 group-data-zoomed/lightbox-popup:-translate-x-[calc(100%+1.5rem)]",
          "group-data-starting-style/lightbox-popup:[translate:var(--lightbox-from-dock-start,0_-50%)]! group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[translate:var(--lightbox-to-dock-start,0_-50%)]!",
          "group-data-starting-style/lightbox-popup:[scale:var(--lightbox-from-dock-scale,1)]! group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[scale:var(--lightbox-to-dock-scale,1)]!",
        ],
        end: [
          "top-[calc(50%-1.125rem)] right-4 -translate-y-1/2 group-data-zoomed/lightbox-popup:translate-x-[calc(100%+1.5rem)]",
          "group-data-starting-style/lightbox-popup:[translate:var(--lightbox-from-dock-end,0_-50%)]! group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[translate:var(--lightbox-to-dock-end,0_-50%)]!",
          "group-data-starting-style/lightbox-popup:[scale:var(--lightbox-from-dock-scale,1)]! group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[scale:var(--lightbox-to-dock-scale,1)]!",
        ],
        bottom: [
          "inset-x-0 bottom-4 group-data-zoomed/lightbox-popup:translate-y-[calc(100%+1.5rem)]",
          "group-data-starting-style/lightbox-popup:[translate:var(--lightbox-from-dock-bottom,0_0)]! group-data-ending-style/lightbox-popup:group-data-return/lightbox-popup:[translate:var(--lightbox-to-dock-bottom,0_0)]!",
        ],
      },
    },
  },
);

// They can sit over the photo's edges, so they carry their own fill and edge to read on any photo.
// Closing, they travel back without fading and land on the page's arrows, which show while the
// frame holds focus, as it does once the view hands focus back. As on the page, the arrow that
// leads nowhere fades out rather than dimming, and fades back in once there is somewhere to go.
export const lightboxNavVariants = cva([
  "transition-[opacity,background-color] duration-(--duration-base) ease-out disabled:opacity-0!",
  "rounded-full bg-background/50 text-foreground shadow-border backdrop-blur-md hover:bg-background/70",
  "group-data-arrowing/lightbox-popup:ring-0! group-data-arrowing/lightbox-popup:ring-offset-0!",
]);

// The full-screen photo's zoom control: the zoom-in cursor at rest, the grab cursors once zoomed.
export const lightboxZoomVariants = cva([
  "group/lightbox-zoom block cursor-zoom-in touch-none rounded-[inherit] p-0 outline-none select-none",
  "data-zoomed:cursor-grab data-zoomed:data-dragging:cursor-grabbing",
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-black",
  "group-data-arrowing/lightbox-popup:ring-0! group-data-arrowing/lightbox-popup:ring-offset-0!",
]);

// Zoomed with `translate` and `scale`, eased between zoom levels; a drag follows the pointer
// directly.
export const lightboxPopupImageVariants = cva([
  "block h-auto max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] rounded-[inherit] select-none",
  "transition-[translate,scale,opacity] duration-(--duration-slower) ease-out group-data-dragging/lightbox-zoom:transition-none",
  // Moving to another photo fades the new one in.
  "data-swapped:starting:opacity-0",
]);
