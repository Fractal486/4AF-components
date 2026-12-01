import Image from "next/image";
import type { Metadata } from "next";
import Link from "next/link";
import { GitHubMark } from "@/components/site/github-mark";
import { InlineLink } from "@/components/inline-link";
import { CopyLine } from "@/components/landing/copy-line";
import { RevealGate } from "@/components/landing/reveal";
import { HeroSky } from "@/components/landing/hero-sky";
import { BaseUIMark, ReactMark } from "@/components/landing/title-marks";
import { REPOSITORY } from "@/lib/site-nav";
import { LICENSE_HREF, LLMS_TXT_URL, SKILL_INSTALL_COMMAND, pageAlternates } from "@/lib/site";
import { CopyButton } from "@/registry/ui/copy-button/copy-button";
import { BlurText } from "@/registry/ui/blur-text/blur-text";
import { Button } from "@/registry/ui/button/button";
import "@/components/landing/hero.css";

export const metadata: Metadata = {
  alternates: pageAlternates("/"),
};

/**
 * Milliseconds between the title's letters (and logos). With each letter's slower blur
 * (reveal.css), the title settles at about 1.8s, a little before the sky's 2.4s intro.
 */
const TITLE_STAGGER = 30;

/** The install command's last part, kept on one line when the command wraps. */
const SKILL_FLAG = SKILL_INSTALL_COMMAND.slice(SKILL_INSTALL_COMMAND.lastIndexOf(" --") + 1);

export default function IndexPage() {
  return (
    <>
      <RevealGate />
      {/* Without JavaScript the gate never opens, so run the entrance straight away. */}
      <noscript>
        <style>{".landing-reveal,.landing-title .animate-blur-text-in{animation-play-state:running}"}</style>
      </noscript>
      {/* One screen: the copy in a near-black sky, over an arch of indigo tiles (Pixel Horizon)
          cresting below it. A press on the open page swaps the sky for ASCII Horizon and back.
          The sky is dark in both themes, so the hero takes the dark theme's tokens (`dark`).
          It fills the large viewport (`lvh`), so on phones it runs on under the browser's
          translucent toolbars rather than stopping at their edge. */}
      <div data-hero>
        <HeroSky className="dark flex min-h-lvh flex-col bg-background text-foreground">
          <header data-hero-copy="" className="flex flex-col items-center px-5 pt-[calc(3.5rem_+_clamp(1rem,5.5vh,3rem))] pb-10 sm:pt-[calc(3.5rem_+_clamp(0.75rem,6.5vh,5rem))] text-center sm:px-10 sm:pb-24 lg:pt-[clamp(0.5rem,6vh,4.25rem)]">
            {/* A short top padding keeps the copy high, clear of the arch (which HeroSky lowers
                under it when the window is short). */}
            {/* Three fixed lines at every width, so phones break it as desktop does. BlurText keeps
                the newlines; a no-break space keeps the name "Base UI" together. The runs share one
                stagger, offset so the letters and logos enter in reading order. */}
            <h1 className="landing-title mb-7 sm:mb-8 text-[length:clamp(1.9rem,4vw,3.25rem)] leading-[1.08] font-semibold tracking-[-0.035em] text-balance">
              <BlurText stagger={TITLE_STAGGER}>{"Minimal "}</BlurText>
              <ReactMark delay={7 * TITLE_STAGGER} />
              <BlurText stagger={TITLE_STAGGER} delay={8 * TITLE_STAGGER}>{"React\ncomponents built\non "}</BlurText>
              <BaseUIMark delay={30 * TITLE_STAGGER} />
              <BlurText stagger={TITLE_STAGGER} delay={31 * TITLE_STAGGER}>{"Base UI."}</BlurText>
            </h1>
            {/* Natural widths, a notch smaller on phones so the row fits. The outline button is
                glass, so the sky shows through it. */}
            <div className="landing-reveal flex flex-wrap items-center justify-center gap-x-3 gap-y-2 [--reveal-delay:900ms]">
              <Button asChild size="lg" className="px-3 text-xs min-[360px]:px-4 min-[360px]:text-sm sm:px-5 sm:text-base">
                <Link href="/docs/reference/components">Browse components</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="gap-2 bg-background/40 px-3 text-xs backdrop-blur-md min-[360px]:px-4 min-[360px]:text-sm sm:gap-3 sm:px-5 sm:text-base"
              >
                <a href={REPOSITORY} target="_blank" rel="noopener noreferrer">
                  <GitHubMark />
                  View on GitHub
                </a>
              </Button>
            </div>
            {/* The agents' entry point and the skill, as copyable lines. The URL is page text, so an
                agent given only the site's address finds it too. Phones show two copy buttons
                instead; the lines stay in the page, only hidden. */}
            <div className="landing-reveal mt-4 flex items-center justify-center gap-1 sm:hidden [--reveal-delay:1050ms]">
              <CopyButton value={LLMS_TXT_URL} size="sm" variant="plain" className="text-xs text-muted-foreground">
                Copy llms.txt
              </CopyButton>
              <CopyButton value={SKILL_INSTALL_COMMAND} size="sm" variant="plain" className="text-xs text-muted-foreground">
                Copy skill command
              </CopyButton>
            </div>
            <div className="landing-reveal mt-9 hidden flex-col items-center gap-3 sm:flex [--reveal-delay:1050ms]">
              <div className="flex flex-col items-center">
                <p className="text-xs text-muted-foreground">For agents</p>
                <CopyLine value={LLMS_TXT_URL} className="text-primary" />
              </div>
              <div className="flex flex-col items-center">
                <p className="text-xs text-muted-foreground">Install the agent skill</p>
                <CopyLine value={SKILL_INSTALL_COMMAND} className="text-center text-primary">
                  {/* When it wraps, the flag moves down whole, never split after its dashes. */}
                  {SKILL_INSTALL_COMMAND.slice(0, -SKILL_FLAG.length)}
                  <span className="whitespace-nowrap">{SKILL_FLAG}</span>
                </CopyLine>
              </div>
            </div>
            <p className="landing-reveal mt-12 text-[11px] text-muted-foreground sm:mt-7 sm:text-xs [--reveal-delay:1200ms]">
              By{" "}
              <InlineLink href="https://selfsimilar.dev">
                {/* Decorative: the label names the link. Served at 5x its 16px size. */}
                <Image
                  src="/fractal.webp"
                  alt=""
                  width={80}
                  height={80}
                  unoptimized
                  className="mr-1 inline-block size-4 align-[-0.35em] outline-none"
                />
                Fractal
              </InlineLink>
              {" · "}
              <InlineLink href={LICENSE_HREF}>MIT-0 License</InlineLink>
            </p>
          </header>
        </HeroSky>
      </div>
    </>
  );
}
