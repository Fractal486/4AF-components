"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { duration } from "@/registry/lib/motion";

export function CopyIcon({ copied, fitButton = false, greenOnSuccess = true }: {
  copied: boolean;
  fitButton?: boolean;
  greenOnSuccess?: boolean;
}) {
  const maskId = useId();
  const reduced = useReducedMotion();
  const side = copied ? 14.5 : 10.5;
  const shape = { width: side, height: side, rx: copied ? side / 2 : 2 };
  const front = { ...shape, attrX: 4.75, attrY: copied ? 4.75 : 8.75 };
  const back = { ...shape, attrX: copied ? 4.75 : 8.75, attrY: 4.75 };
  const slide = { duration: reduced ? 0 : duration.base, ease: [0.2, 0.8, 0.2, 1] as const };

  return (
    <svg data-slot="copy-icon" aria-hidden="true" width="18" height="18" viewBox={fitButton ? "3.27 3.27 17.46 17.46" : "0 0 24 24"} fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" className={copied && greenOnSuccess ? "text-success-500" : undefined}>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
          <rect width="24" height="24" fill="white" stroke="none" />
          <motion.rect initial={false} animate={front} transition={slide} fill="black" stroke="black" />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        <motion.rect initial={false} animate={back} transition={slide} />
      </g>
      <motion.rect initial={false} animate={front} transition={slide} />
      <motion.path d="m9 12 2 2.25 4-4.5" initial={false}
        animate={{ opacity: copied ? 1 : 0, pathLength: copied ? 1 : 0 }}
        transition={{
          opacity: { duration: reduced ? 0 : duration.fast },
          pathLength: { duration: copied && !reduced ? duration.fast : 0, delay: copied || reduced ? 0 : duration.fast },
        }}
      />
    </svg>
  );
}
