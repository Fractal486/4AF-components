import Image from "next/image";
import type { ComponentProps } from "react";
import { DocsCodePre } from "@/components/docs-code-block";

/**
 * The agent skill page's code block, with the agents' logos in its header strip in place of the
 * language icon. The 3× asset is already sized for the 20px strip. `outline-none` keeps
 * the theme's image outline from boxing in the logos.
 */
export function AgentsCodePre(props: ComponentProps<typeof DocsCodePre>) {
  return (
    <DocsCodePre
      {...props}
      icon={
        <Image src="/agents.avif" alt="" width={137} height={60} unoptimized className="aspect-[365/160] h-5 w-auto outline-none" />
      }
    />
  );
}
