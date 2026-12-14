import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/registry/lib/cn";

export interface PageLink {
  title: string;
  href: string;
}

export function PageNavigation({ previous, next, className }: {
  previous?: PageLink;
  next?: PageLink;
  className?: string;
}) {
  if (!previous && !next) return null;
  return (
    <nav aria-label="Pages" className={cn("grid grid-cols-2 gap-3 border-t pt-6", className)}>
      {previous ? <PageCard link={previous} direction="previous" /> : <span />}
      {next ? <PageCard link={next} direction="next" /> : null}
    </nav>
  );
}

function PageCard({ link, direction }: { link: PageLink; direction: "previous" | "next" }) {
  const previous = direction === "previous";
  return (
    <Link
      href={link.href}
      className={cn(
        "flex flex-col gap-1 rounded-lg p-3 outline-none transition-[background-color] duration-(--duration-fast) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
        !previous && "items-end text-right",
      )}
    >
      <span className="flex items-center gap-1 text-2xs text-subtle-foreground">
        {previous ? <ArrowLeft className="size-3" aria-hidden /> : null}
        {previous ? "Previous" : "Next"}
        {previous ? null : <ArrowRight className="size-3" aria-hidden />}
      </span>
      <span className="text-sm font-medium">{link.title}</span>
    </Link>
  );
}
