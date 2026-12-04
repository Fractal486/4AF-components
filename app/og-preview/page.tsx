import Image from "next/image";
import type { Metadata } from "next";
import { Suspense } from "react";
import { RevealGate } from "@/components/landing/reveal";
import { BaseUIMark, ReactMark } from "@/components/landing/title-marks";
import { BlurText } from "@/registry/ui/blur-text/blur-text";
import "@/components/landing/hero.css";
import { OgSky } from "./og-sky";

/** The landing's letter stagger (app/(site)/page.tsx), so the title enters as it does there. */
const TITLE_STAGGER = 30;

export const metadata: Metadata = {
  title: "Sharing image — 4AF",
  robots: { index: false, follow: false },
};

/**
 * The sharing image's composition, at its 1200 × 630 size: the landing hero's title and Pixel
 * Horizon arch without the controls. It is not linked from anywhere; `app/opengraph-image.png`
 * is a 2x capture of this page (`pnpm og:build`, with `pnpm dev` running), so redo it whenever
 * the landing's look changes. It plays the landing's entrance too, which `pnpm og:gif` records
 * to the Downloads folder. `?sky=ascii&palette=ring` starts it on another sky or palette.
 */
export default function OgPreviewPage() {
  return (
    <>
      <RevealGate />
      <main className="dark h-[630px] w-[1200px] bg-background text-foreground">
        {/* A fixed frame for the capture: no scrollbar, or the gutter globals.css reserves for one,
            eats into its width. */}
        <style>{"html{scrollbar-gutter:auto}html,body{overflow:hidden}"}</style>
        {/* The address picks the sky, so it renders in the browser. */}
        <Suspense>
          <OgSky className="dark flex h-full w-full flex-col bg-background text-foreground">
            <header data-hero-copy="" className="flex flex-col items-center px-10 pt-11 pb-6 text-center">
              <div className="landing-reveal mb-7 inline-flex h-6 items-center gap-2.5 text-[17px] font-semibold tracking-[-0.01em] [--reveal-delay:900ms]">
                <Image src="/icon.png" alt="" width={822} height={724} unoptimized className="h-[18px] w-auto shrink-0 outline-none" />
                4AF Components
              </div>
              <h1 className="landing-title mb-6 text-[64px] leading-[1.08] font-semibold tracking-[-0.035em]">
                {/* The marks carry their own gap after them. */}
                <BlurText stagger={TITLE_STAGGER}>{"Minimal "}</BlurText>
                <ReactMark delay={7 * TITLE_STAGGER} />
                <BlurText stagger={TITLE_STAGGER} delay={8 * TITLE_STAGGER}>{"React\ncomponents built\non "}</BlurText>
                <BaseUIMark delay={30 * TITLE_STAGGER} />
                <BlurText stagger={TITLE_STAGGER} delay={31 * TITLE_STAGGER}>{"Base UI."}</BlurText>
              </h1>
              <p className="landing-reveal font-mono text-[15px] text-muted-foreground [--reveal-delay:1050ms]">4af.selfsimilar.dev</p>
            </header>
          </OgSky>
        </Suspense>
      </main>
    </>
  );
}
