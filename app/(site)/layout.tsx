import type { ReactNode } from "react";
import { SiteShell } from "@/components/site/site-shell";
import { REPOSITORY, siteNav } from "@/lib/site-nav";

/**
 * The site shell, shared by the overview and every docs page. Being a layout, it stays
 * mounted across navigation, so the rail keeps its scroll position between pages.
 */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <SiteShell nav={siteNav()} repository={REPOSITORY}>
      {children}
    </SiteShell>
  );
}
