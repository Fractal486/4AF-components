"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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
  const headerRef = useRef<HTMLDivElement>(null);
  const [docsRailHidden, setDocsRailHidden] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const header = headerRef.current;
      if (!header) return;
      if (!event.ctrlKey) header.removeAttribute("data-sidebar-shortcut");
      if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.key.toLowerCase() !== "b"
        || event.defaultPrevented || event.repeat || event.isComposing) return;

      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable
        || target.closest("input, textarea, select, [role=textbox], [data-sidebar-scope]"))) return;

      const controls = header.querySelectorAll<HTMLButtonElement>('button[aria-keyshortcuts~="Control+B"]');
      const trigger = Array.from(controls).find((button) => button.getClientRects().length > 0);
      const dialog = target instanceof Element && target.closest("dialog, [role=dialog], [role=alertdialog]");
      if (dialog && dialog.id !== trigger?.getAttribute("aria-controls")) return;

      event.preventDefault();
      if (trigger) {
        header.setAttribute("data-sidebar-shortcut", "");
        trigger.click();
      } else {
        setDocsRailHidden((hidden) => !hidden);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    // Full width: component pages fill the main area; reading pages centre an ArticleColumn.
    <div className={cn("w-full", !overlay && !docsRailHidden && "lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start")}>
      <div
        ref={headerRef}
        data-slot="site-header"
        data-overlay={overlay ? "" : undefined}
        className={cn(
          "sticky top-0 z-30 border-b bg-background lg:h-dvh lg:border-b-0",
          !overlay && docsRailHidden && "lg:hidden",
          // Over the hero the column takes no input of its own; the rail opts its parts back in.
          overlay && "lg:pointer-events-none lg:fixed lg:inset-0 lg:bg-transparent",
          // Below lg the bar floats over the hero, which runs up behind it.
          overlay && "max-lg:fixed max-lg:inset-x-0 max-lg:border-b-0 max-lg:bg-transparent",
        )}
      >
        <SiteRail nav={nav} repository={repository} overlay={overlay} />
      </div>
      <main className="min-w-0">{children}</main>
    </div>
  );
}
