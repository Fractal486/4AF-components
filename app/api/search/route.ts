import { createFromSource } from "fumadocs-core/search/server";
import { source } from "@/lib/source";
import { playgroundDemos } from "@/stories/demo-names";

export const dynamic = "force-static";

// Export the index once; Fumadocs searches it in the browser.
export const { staticGET: GET } = createFromSource(source, {
  buildIndex(page) {
    const { title, description, structuredData } = page.data;
    const playground = page.slugs.length === 1 && playgroundDemos(page.slugs[0]!, title).length > 0;
    // Only playground body text needs a docs-tab destination. The description lives in its header.
    return {
      id: page.url,
      url: page.url,
      title,
      description,
      structuredData: playground ? {
        ...structuredData,
        contents: structuredData.contents.map((block) =>
          block.heading || block.content === description ? block : { ...block, heading: "docs" }),
      } : structuredData,
    };
  },
});
