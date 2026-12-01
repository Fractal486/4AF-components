/**
 * Where the public site lives. The registry, the Markdown docs, and `llms.txt` are all served
 * from here. If the library moves, update registry.json and the written guides' absolute
 * URLs as well as this constant.
 *
 * Plain constants with relative imports only: `lib/component-reference.ts` imports this file,
 * and the docs tests read both outside Next.
 */
export const SITE_URL = "https://4af.selfsimilar.dev";

// The included SKILL.md lives beside its references/ directory only inside the downloaded skill.
export const HOSTED_SKILL_PATH = "/docs/reference/agent-skill/skill";
export const HOSTED_SKILL_CATALOG = "/docs/reference/agent-skill/component-catalog";
export const ARCHIVED_SKILL_CATALOG = "references/component-catalog.md";

/** Next replaces nested metadata fields, so keep the agent link alongside each canonical. */
export function pageAlternates(pathname: string) {
  return {
    canonical: `${SITE_URL}${pathname}`,
    types: { "text/plain": `${SITE_URL}/llms.txt` },
  };
}

/** The address a registry item is installed from, e.g. `…/r/button.json`. */
export function registryItemUrl(name: string) {
  return `${SITE_URL}/r/${name}.json`;
}

/** Install one registry item into a configured shadcn project without a namespace registration. */
export function publicInstallCommand(name: string) {
  return `npx shadcn@latest add ${registryItemUrl(name)}`;
}

/**
 * Installs the 4AF agent skill with the skills.sh CLI, from the library's own repository.
 * `--skill` picks it out: the repository also holds the blueprint-drawing skill used to
 * build the site.
 */
export const SKILL_INSTALL_COMMAND = "npx skills add Fractal486/4AF-components --skill 4af-components";

/** The agents' entry point, copied from the landing page's "For agents" button. */
export const LLMS_TXT_URL = `${SITE_URL}/llms.txt`;

/** The license paragraph, linked from the landing byline and the rail footer. */
export const LICENSE_HREF = "/docs/reference/installation#license";
