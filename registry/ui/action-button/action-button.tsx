"use client";

import { TriangleAlert } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/registry/lib/cn";
import { morphVariants, spring } from "@/registry/lib/motion";
import { useAction, type ActionStatus, type ActionRevertAfter } from "@/registry/lib/use-action";
import { CheckMark } from "@/registry/lib/check-mark";
import { LoadingIndicator } from "@/registry/lib/loader";
import { Button, type ButtonProps } from "@/registry/ui/button/button";
import { Morph, type MorphEffect } from "@/registry/ui/morph/morph";

export type { ActionStatus, ActionRevertAfter };

/**
 * The shared drawn tick, sized by Button's icon rules; it lets the swap land, then strokes.
 * The delay waits out most of Morph's grow-and-sharpen, so the stroke is seen drawing rather
 * than being already whole by the time the blur clears.
 */
function AnimatedCheck() {
  return <CheckMark checked appear delay={0.13} className="" data-slot="action-button-check" />;
}

export interface ActionButtonProps
  extends Omit<ButtonProps, "loading" | "children" | "asChild"> {
  /** The work. Return a promise and the button waits for it. */
  action?: () => void | Promise<unknown>;
  /** Drive feedback from a form or another external owner. */
  status?: ActionStatus;
  onStatusChange?: (status: ActionStatus) => void;
  /** Rejection reason when the status is controlled externally. */
  error?: unknown;
  /** The resting label. */
  children?: ReactNode;
  /** A resting glyph, or one persistent glyph that animates between idle and success. */
  icon?: ReactNode | ((succeeded: boolean) => ReactNode);
  /**
   * Which side of the label the glyph sits on — the resting icon and the pending, success,
   * and error glyphs that replace it. Defaults to `"start"`.
   */
  iconPosition?: "start" | "end";
  /** Labels per state. Each falls back to the resting label. */
  labels?: { pending?: ReactNode; success?: ReactNode; error?: ReactNode | ((error: unknown) => ReactNode) };
  /**
   * `"widest"` (the default) holds the button at the width of its widest state. `"current"`
   * fits it to the showing state and animates the width as the state changes.
   */
  sizing?: "widest" | "current";
  /**
   * How the label animates between states. `"characters"` morphs the letters two text
   * labels share into place, and `"blur"` also lifts changed letters in and out of focus;
   * `"swap"` replaces the whole label. A JSX label always swaps.
   * @default "characters"
   */
  labelEffect?: MorphEffect;
  /** Whether pending keeps its label beside the loader or shows only a centered loader. */
  pendingMode?: "label" | "icon";
  /** How long the outcome holds before returning to idle, in ms. */
  revertAfter?: ActionRevertAfter;
  /**
   * Don't show `pending` until the action has been running this long, in ms.
   *
   * Defaults to 0 — the press must be answered on the frame it happens, or the button
   * feels broken. Raise it only when the action is genuinely near-instant (a clipboard
   * write, a warm cache), where a spinner would flash for a single frame on its way to
   * the check mark and read as a glitch rather than as progress.
   */
  pendingDelay?: number;
  /** Announced to screen readers. A state change they can't see is a state change
      they don't know about. */
  announce?: { pending?: string; success?: string; error?: string };
  onSuccess?: () => void;
  onError?: (error: unknown) => void;
}

/**
 * A button that runs something, shows how it went, and puts itself away.
 *
 * The state machine lives in `useAction` — the double-submit guard, the revert clock,
 * the unmount safety, the failure that must never render as success. It's a hook because
 * the same machine has to drive things that aren't buttons (a menu row that briefly
 * reads "Copied"), and those can't borrow a button's markup to get its behaviour. What's
 * left here is the presentation: the Morph between the four states, and the one thing
 * the hook can't do — saying the outcome out loud.
 */
export function ActionButton({
  action,
  status: controlledStatus,
  onStatusChange,
  error: controlledError,
  children,
  icon,
  iconPosition = "start",
  labels,
  loader,
  sizing = "widest",
  labelEffect = "characters",
  pendingMode = "label",
  revertAfter = 2000,
  pendingDelay = 0,
  announce,
  disabled,
  focusableWhenDisabled,
  variant,
  size,
  onClick,
  onSuccess,
  onError,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: ActionButtonProps) {
  const { status, error, run, buttonProps } = useAction({
    action,
    status: controlledStatus,
    onStatusChange,
    revertAfter,
    pendingDelay,
    onSuccess,
    onError,
  });

  const errorLabel = typeof labels?.error === "function"
    ? status === "error" ? labels.error(controlledError !== undefined ? controlledError : error) : undefined
    : labels?.error;
  const resolvedLabels = { ...labels, error: errorLabel };

  const reduceMotion = useReducedMotion();
  // The Morph's own transition, so the icon-only swap moves exactly like every other one.
  const swap = reduceMotion ? { duration: 0 } : spring.clean;
  const pendingIconOnly = pendingMode === "icon" && status === "pending";
  // Which label is actually showing, and — the part that matters — whether it differs from
  // the resting one at all. A status with no override of its own keeps the idle key, so the
  // label doesn't animate a swap for a change that never touched it.
  // Icon-only pending deliberately keeps the idle label in the hidden sizer. That preserves
  // the button's accessible name while the centered loader is drawn over the whole content
  // box.
  const override = status === "idle" || pendingIconOnly ? undefined : resolvedLabels[status];
  const labelKey = pendingIconOnly ? "idle" : override == null ? "idle" : status;
  // With no status label the wording never changes, so a letter effect would only download
  // Morph's text engine for nothing.
  const labelChanges = labels?.pending != null || labels?.success != null || labels?.error != null;
  const sharedIcon = typeof icon === "function";
  const glyphKey = pendingIconOnly || (sharedIcon && status === "success") ? "idle" : status;
  const fit = sizing === "current";
  const glyph = (
    <Morph
      activeKey={glyphKey}
      sizing={sizing}
      items={{
        idle: sharedIcon ? icon(status === "success") : icon,
        pending: <LoadingIndicator loader={loader} />,
        success: <AnimatedCheck />,
        error: <TriangleAlert />,
      }}
    />
  );
  const labelled =
    Boolean(children) ||
    Boolean(labels && (labels.pending ?? labels.success ?? errorLabel));
  // While idle, a label-only action still reserves the status glyph's width so its button
  // never resizes when it runs. That leading-only slot would otherwise push the visible
  // label to the right, so centre the idle label by half the reserved slot and gap. Once a
  // status glyph is visible, the icon-and-label group should be centred as a group.
  // Intentional icon-plus-label actions stay centred in every state.
  // The nudge points away from the reserved slot, so it flips with `iconPosition`.
  // A fitted button reserves nothing, so it has nothing to compensate for. It drops the
  // glyph's gap instead while no glyph is showing, on the same clock as the Morph's width.
  const labelOnlyOffset =
    !fit && !icon && labelled && status === "idle"
      ? size === "xs" || size === "sm"
        ? iconPosition === "end" ? "translate-x-2.5" : "-translate-x-2.5"
        : size === "icon-xs" || size === "icon-sm" || size === "icon" || size === "icon-lg"
          ? iconPosition === "end" ? "translate-x-2" : "-translate-x-2"
          : iconPosition === "end" ? "translate-x-3" : "-translate-x-3"
      : undefined;

  return (
    <>
      <Button
        variant={variant}
        size={size}
        loader={loader}
        // Composed rather than owned outright, and taken off the spread below so nothing
        // can quietly replace it. A Base UI part that renders this button — a toolbar item,
        // a menu trigger — hands down its own click handling through the same prop, and
        // letting that land last meant the action simply never ran.
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) void run();
        }}
        onPointerEnter={(event) => { onPointerEnter?.(event); buttonProps.onPointerEnter(event); }}
        onPointerLeave={(event) => { onPointerLeave?.(event); buttonProps.onPointerLeave(); }}
        onFocus={(event) => { onFocus?.(event); buttonProps.onFocus(event); }}
        onBlur={(event) => { onBlur?.(event); buttonProps.onBlur(); }}
        onKeyDown={(event) => { onKeyDown?.(event); buttonProps.onKeyDown(event); }}
        disabled={disabled || status === "pending"}
        focusableWhenDisabled={(!disabled && status === "pending") || focusableWhenDisabled}
        aria-busy={status === "pending" || undefined}
        data-status={status}
        data-pending-mode={pendingMode}
        data-sizing={sizing}
        data-icon-position={iconPosition}
        {...props}
      >
        {/* The outer grid keeps one intrinsic content box. In icon-only pending mode the
            regular group remains as an invisible sizer, and the loader is centred over it;
            taking the label out of flow would make the button shrink while it is busy. */}
        <span
          data-slot="action-button-content"
          className="relative inline-grid place-items-center gap-[inherit]"
        >
          {/* One box, so `iconEdges` still sees a single child and the padding doesn't move
              — and `gap-[inherit]` so the space between glyph and label is the button's own,
              per size, rather than a second copy of that number. */}
          {/* Icon-only pending morphs this whole group out as the loader morphs in, in the
              Morph's own poses, rather than cutting it: the group cannot change key and
              unmount, because its label is still the button's accessible name. The label-only
              offset slides rather than jumps, so the label never moves without animating. */}
          <motion.span
            data-slot="action-button-group"
            data-state={pendingIconOnly ? "hidden" : "visible"}
            className={cn(
              "inline-flex items-center ease-out",
              fit
                ? "transition-[gap] duration-(--duration-base)"
                : "transition-[translate] duration-(--duration-fast)",
              fit && glyphKey === "idle" && icon == null ? "gap-0" : "gap-[inherit]",
              labelOnlyOffset,
            )}
            variants={morphVariants}
            initial={false}
            animate={pendingIconOnly ? "exit" : "animate"}
            transition={swap}
          >
            {/* The glyph morphs in its own box, separately from the label, and that split is
                the whole point. The loader is a text glyph — roughly half the advance width
                of a 16px icon — so morphing the two together centres the narrower state and
                slides the label sideways every time the status changes. Apart, the glyph
                swaps inside a box as wide as the widest glyph and the label holds still.
                It's the same split the menu's action row makes, for the same reason.

                Each Morph is handed every state at once, so the button reserves the width of
                the widest and never resizes as it moves through them. A button that changes
                width mid-action moves the target out from under the cursor — and here the
                cursor is still on it, waiting. `sizing="current"` trades that away on
                purpose. */}
            {iconPosition === "start" && glyph}
            {labelled && (
              <Morph
                activeKey={labelKey}
                sizing={sizing}
                effect={labelChanges ? labelEffect : "swap"}
                items={{
                  idle: children,
                  pending: labels?.pending,
                  success: labels?.success,
                  error: errorLabel,
                }}
              />
            )}
            {iconPosition === "end" && glyph}
          </motion.span>

          <AnimatePresence initial={false}>
            {pendingIconOnly && (
              <motion.span
                data-slot="action-button-pending-icon"
                data-state="visible"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 inline-grid place-items-center"
                variants={morphVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={swap}
              >
                <LoadingIndicator loader={loader} />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      </Button>

      {/* Politely, so it waits for a pause rather than interrupting. The pending
          announcement matters most: a sighted user sees a spinner, everyone else gets
          silence unless you say something. */}
      <span role="status" aria-live="polite" className="sr-only">
        {status === "pending" && (announce?.pending ?? "Working")}
        {status === "success" && (announce?.success ?? "Done")}
        {status === "error" && (announce?.error ?? (typeof errorLabel === "string" ? errorLabel : "Something went wrong"))}
      </span>
    </>
  );
}
