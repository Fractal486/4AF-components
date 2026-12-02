import Image from "next/image";
import type { Metadata } from "next";
import { HeroSky } from "@/components/landing/hero-sky";
import { BaseUIMark, ReactMark } from "@/components/landing/title-marks";
import "@/components/landing/hero.css";

export const metadata: Metadata = {
  title: "Sharing image — 4AF",
  robots: { index: false, follow: false },
};

/**
 * The sharing image's composition, at its 1200 × 630 size: the landing hero's title and Pixel
 * Horizon arch without the controls. It is not linked from anywhere; `app/opengraph-image.png`
 * is a 2x capture of this page (`pnpm og:build`, with `pnpm dev` running), so redo it whenever
 * the landing's look changes.
 */
export default function OgPreviewPage() {
  return (
    <main className="dark h-[630px] w-[1200px] bg-background text-foreground">
      {/* A fixed frame for the capture: no scrollbar, or the gutter globals.css reserves for one,
          eats into its width. */}
      <style>{"html{scrollbar-gutter:auto}html,body{overflow:hidden}"}</style>
      <HeroSky className="dark flex h-full w-full flex-col bg-background text-foreground">
        <header data-hero-copy="" className="flex flex-col items-center px-10 pt-11 pb-6 text-center">
          <div className="mb-7 inline-flex h-6 items-center gap-2.5 text-[17px] font-semibold tracking-[-0.01em]">
            <Image src="/icon.png" alt="" width={822} height={724} unoptimized className="h-[18px] w-auto shrink-0 outline-none" />
            4AF Components
          </div>
          <h1 className="mb-6 text-[64px] leading-[1.08] font-semibold tracking-[-0.035em]">
            {/* The marks carry their own gap after them. */}
            Minimal <ReactMark delay={0} />React
            <br />
            components built
            <br />
            on <BaseUIMark delay={0} />Base UI.
          </h1>
          <p className="font-mono text-[15px] text-muted-foreground">4af.selfsimilar.dev</p>
        </header>
      </HeroSky>
    </main>
  );
}
