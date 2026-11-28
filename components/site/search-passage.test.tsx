import { fireEvent, render, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { selectSearchPassage, snippetDestination, SearchPassage } from "./search-passage";

it("highlights the searched words in the selected passage across inline markup", async () => {
  const scroll = vi.fn();
  const previousScroll = Element.prototype.scrollIntoView;
  const rect = new DOMRect(0, 0, 20, 16);
  const rects = Object.assign([rect], { item: (index: number) => index === 0 ? rect : null });
  const boxes = vi.spyOn(Element.prototype, "getClientRects").mockReturnValue(rects);
  Element.prototype.scrollIntoView = scroll;
  try {
    const item = { id: "example", url: "/docs/example", type: "text" as const,
      content: "Use the copy button here.",
      hastContent: { type: "root" as const, children: [{ type: "text" as const, value: "Use the copy button here." }] },
    };
    const result = snippetDestination(item);
    expect(result.url).toBe("/docs/example#docs");
    selectSearchPassage(result, "copy button");
    history.replaceState(null, "", result.url);
    render(<article>
      <SearchPassage path="/docs/example" />
      <p>Another copy button.</p>
      <p>Use the <strong>copy</strong> button here.</p>
    </article>);
    await waitFor(() => expect(Array.from(document.querySelectorAll("mark"), (mark) => mark.textContent)).toEqual(["copy", "button"]));
    expect(scroll.mock.contexts[0]).toBe(document.querySelector("strong mark"));
    const first = document.querySelector("mark")!;
    fireEvent(first, Object.assign(new Event("animationend"), { animationName: "docs-passage-fade" }));
    expect(document.querySelector("mark")).toBeNull();
    // Re-select while the closing dialog still hides the article.
    const article = document.querySelector("article")!;
    article.parentElement!.setAttribute("aria-hidden", "true");
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.dataset.state = "closed";
    document.body.append(dialog);
    selectSearchPassage(result, "copy button");
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(document.querySelector("mark")).toBeNull();
    dialog.remove();
    article.parentElement!.removeAttribute("aria-hidden");
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2));
    expect(document.querySelector("strong mark")).toHaveTextContent("copy");
  } finally {
    history.replaceState(null, "", "/");
    Element.prototype.scrollIntoView = previousScroll;
    boxes.mockRestore();
  }
});
