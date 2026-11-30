"use client";

import type { ReactNode } from "react";
import { CopyButton } from "@/registry/ui/copy-button/copy-button";
import { cn } from "@/registry/lib/cn";

export function CopyLine({ value, className, children }: { value: string; className?: string; children?: ReactNode }) {
  return (
    <CopyButton
      value={value}
      labels={{ copy: "Copy", copied: "Copied!", failed: "Couldn't copy" }}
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
  );
}
