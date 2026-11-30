"use client";

import { useState, type ReactNode } from "react";
import { CopyButton } from "@/registry/ui/copy-button/copy-button";
import type { ActionStatus } from "@/registry/lib/use-action";
import { Tooltip } from "@/registry/ui/tooltip/tooltip";
import { cn } from "@/registry/lib/cn";

export function CopyLine({ value, className, children }: { value: string; className?: string; children?: ReactNode }) {
  const [status, setStatus] = useState<ActionStatus>("idle");
  const feedback = status === "success" ? "Copied!" : status === "error" ? "Couldn't copy" : "";

  return (
    <Tooltip content={feedback} open={Boolean(feedback)} className="data-instant:transition-[opacity,scale,translate,filter]">
      <CopyButton
        value={value}
        labels={{ copy: "Copy", copied: "Copied!", failed: "Couldn't copy" }}
        onStatusChange={setStatus}
        revertAfter={1200}
        aria-label={`Copy: ${value}`}
        variant="plain"
        size="sm"
        pressScale={false}
        swapLabel={false}
        className={cn("hero-copy-line h-auto w-fit max-w-full gap-2 p-0 text-left font-mono text-xs leading-6 font-normal text-muted-foreground", className)}
      >
        <span className="min-w-0 wrap-anywhere whitespace-normal">{children ?? value}</span>
      </CopyButton>
    </Tooltip>
  );
}
