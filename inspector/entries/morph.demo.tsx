"use client";

import { Check, FilePen, RefreshCw } from "lucide-react";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Morph, type MorphEffect } from "@/registry/ui/morph/morph";

const STATES = ["draft", "saving", "saved"] as const;
type State = (typeof STATES)[number];

const ICONS: Record<State, ReactNode> = {
  draft: <FilePen />,
  saving: <RefreshCw />,
  saved: <Check />,
};

/**
 * `characters` gets labels that share most of their letters, which glide to their new places;
 * the other effects share the plain status labels.
 */
const STATUS = { draft: "Draft", saving: "Saving changes…", saved: "Saved" };
const LABELS: Record<MorphEffect, Record<State, string>> = {
  swap: STATUS,
  characters: { draft: "Unsaved changes", saving: "Saving changes", saved: "Saved changes" },
  blur: STATUS,
};

/**
 * The box marks: four dashed lines in the border colour the outline used, one along each edge
 * of the box, centred on it and running 80px past both corners, so the corners cross and every
 * line overhangs by the same amount however wide or tall the box is. One colour along the
 * whole line; only the last 60px at each end fade out, the same on every line.
 */
const LINE = "calc(100% + 160px)";
const DASH = "var(--color-border) 0 3px, transparent 3px 6px";
const FADE = "transparent, black 60px, black calc(100% - 60px), transparent";
const HORIZONTAL: CSSProperties = {
  left: "50%",
  width: LINE,
  height: 1,
  translate: "-50% 0",
  background: `repeating-linear-gradient(to right, ${DASH})`,
  maskImage: `linear-gradient(to right, ${FADE})`,
};
const VERTICAL: CSSProperties = {
  top: "50%",
  width: 1,
  height: LINE,
  translate: "0 -50%",
  background: `repeating-linear-gradient(to bottom, ${DASH})`,
  maskImage: `linear-gradient(to bottom, ${FADE})`,
};

/**
 * Morph on its own, outside any control: a status line whose icon and label swap. The box
 * marks wrap the icon and the label's box, so `widest` and `current` sizing show as what they
 * are — a box held at the longest label, or one that follows the showing label.
 */
export function MorphDemo({ sizing, effect, outline }: {
  sizing: "widest" | "current";
  effect: MorphEffect;
  outline: boolean;
}) {
  const [index, setIndex] = useState(0);
  const state = STATES[index]!;

  // Steps through the states on its own, as Badge's demo does.
  useEffect(() => {
    const id = window.setInterval(() => setIndex((current) => (current + 1) % STATES.length), 1800);
    return () => window.clearInterval(id);
  }, []);

  return (
    <p className="relative flex items-center gap-2 text-lg font-medium text-foreground">
      {outline ? (
        <span aria-hidden className="pointer-events-none absolute -inset-1">
          <span className="absolute top-0" style={HORIZONTAL} />
          <span className="absolute bottom-0" style={HORIZONTAL} />
          <span className="absolute left-0" style={VERTICAL} />
          <span className="absolute right-0" style={VERTICAL} />
        </span>
      ) : null}
      {/* Icons share a known box, so they swap with `fixed` sizing and no hidden copies. */}
      <Morph aria-hidden="true" sizing="fixed" className="size-5 text-muted-foreground [&_svg]:size-5" activeKey={state} items={ICONS} />
      <Morph role="status" sizing={sizing} effect={effect} activeKey={state} items={LABELS[effect]} />
    </p>
  );
}
