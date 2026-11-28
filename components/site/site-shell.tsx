"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { NavGroup } from "@/lib/site-nav";
import { cn } from "@/registry/lib/cn";
import { SiteRail } from "./site-rail";

/**
 * The site's columns. Docs pages keep the rail as a column beside the page. The landing page
 * is full screen at `lg`: the rail floats over it, closed to a menu button and the brand, and
 * opens over the hero.
 */
export function SiteShell({
  nav,
  repository,
  children,
}: {
  nav: NavGroup[];
  repository: string;
  children: ReactNode;
}) {
  const overlay = usePathname() === "/";
  return (
    // Full width: component pages fill the main area; reading pages centre an ArticleColumn.
    <div className={cn("w-full", !overlay && "lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start")}>
      <div
        data-slot="site-header"
        className={cn(
          "sticky top-0 z-30 border-b bg-background lg:h-dvh lg:border-b-0",
          // Over the hero the column takes no input of its own; the rail opts its parts back in.
          overlay && "lg:pointer-events-none lg:fixed lg:inset-0 lg:bg-transparent",
        )}
      >
        <SiteRail nav={nav} repository={repository} overlay={overlay} />
      </div>
      <main className="min-w-0">{children}</main>
    </div>
  );
}
