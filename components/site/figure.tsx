import type { ReactNode } from "react";
import { cn } from "@/registry/lib/cn";

/**
 * The unframed figure shared by the reference pages' live illustrations. The Markdown export
 * drops the figures (see lib/get-llm-text.ts); the prose around them carries the values.
 */
export function Figure({
  caption,
  className,
  children,
}: {
  caption?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <figure className="not-prose my-6">
      <div className={className}>{children}</div>
      {caption != null && <figcaption className="mt-2 text-xs text-muted-foreground">{caption}</figcaption>}
    </figure>
  );
}

/** A small mono annotation inside a figure. */
export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("font-mono text-2xs text-muted-foreground tabular-nums", className)}>
      {children}
    </span>
  );
}
