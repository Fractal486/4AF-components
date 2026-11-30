"use client";

import { useEffect, useRef } from "react";
import type { SearchResultRecord } from "fumadocs-core/search/client";

type SnippetNode = SearchResultRecord["hastContent"] | SearchResultRecord["hastContent"]["children"][number];

function plainText(node: SnippetNode): string {
  if (node.type === "text") return node.value;
  if (!("children" in node)) return "";
  if (node.type === "element" && node.tagName === "table") {
    const body = node.children.find((child) => child.type === "element" && child.tagName === "tbody");
    if (body) return plainText(body);
  }
  return node.children.map(plainText).join("");
}

function locate(root: Element, passage: string, query: string) {
  const compact = (value: string) => value.replace(/\s+/g, "").toLowerCase();
  const snippet = compact(passage);
  const words = query.trim().split(/\s+/).map(compact).filter(Boolean);
  if (!snippet || !words.length) return;
  const anchor = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  const blocks = Array.from(root.querySelectorAll("p, li, tr, pre, dt, dd, blockquote"));
  // Repeated wording should resolve to the selected heading's section first.
  const start = anchor && root.contains(anchor)
    ? blocks.findIndex((block) => !!(anchor.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING))
    : 0;
  const ordered = [...blocks.slice(Math.max(0, start)), ...blocks.slice(0, Math.max(0, start))];
  // Prefer a full passage before a shorter list item or paragraph with repeated text.
  const exact = ordered.filter((block) => compact(block.textContent ?? "").includes(snippet));
  for (const block of [...exact, ...ordered.filter((block) => !exact.includes(block))]) {
    const candidate = compact(block.textContent ?? "");
    if (!candidate || (!candidate.includes(snippet) && !snippet.includes(candidate))) continue;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const offsets: { node: Text; offset: number }[] = [];
    let text = "";
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (node.parentElement?.closest('[aria-hidden="true"], .sr-only, .nd-copy-ignore')) continue;
      for (let i = 0; i < node.length; i++) {
        const char = compact(node.data.charAt(i));
        text += char;
        for (let j = 0; j < char.length; j++) offsets.push({ node, offset: i });
      }
    }
    if (!text) continue;
    const index = text.indexOf(snippet);
    if (index < 0 && !snippet.includes(text)) continue;
    const from = Math.max(0, index);
    const part = index < 0 ? text : snippet;
    const ranges: Range[] = [];
    for (const word of new Set(words)) {
      for (let at = part.indexOf(word); at >= 0; at = part.indexOf(word, at + word.length)) {
        const first = offsets[from + at]!;
        const last = offsets[from + at + word.length - 1]!;
        const range = new Range();
        range.setStart(first.node, first.offset);
        range.setEnd(last.node, last.offset + 1);
        ranges.push(range);
      }
    }
    if (ranges.length) return ranges;
  }
}

/** Wrap text locally so a match can have real padding while preserving inline markup. */
function markMatches(root: Element, ranges: Range[]) {
  const restore: (() => void)[] = [];
  const marks: HTMLElement[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (ranges.some((range) => range.intersectsNode(node))) nodes.push(node as Text);
  }

  // Capture offsets before changing the DOM, since Range boundaries are live.
  const matches = nodes.map((node) => ({
    node,
    spans: ranges.filter((range) => range.intersectsNode(node)).map((range) => ({
      start: node === range.startContainer ? range.startOffset : 0,
      end: node === range.endContainer ? range.endOffset : node.length,
    })).sort((a, b) => a.start - b.start),
  }));
  for (const { node, spans } of matches) {
    const wrapper = document.createElement("span");
    wrapper.style.display = "contents";
    let offset = 0;
    for (const { start, end } of spans) {
      if (end <= Math.max(offset, start)) continue;
      if (start > offset) wrapper.append(node.data.slice(offset, start));
      const mark = document.createElement("mark");
      mark.className = "docs-passage-match";
      mark.textContent = node.data.slice(Math.max(offset, start), end);
      wrapper.append(mark);
      marks.push(mark);
      offset = end;
    }
    if (!offset) continue;
    wrapper.append(node.data.slice(offset));
    node.replaceWith(wrapper);
    restore.push(() => wrapper.replaceWith(node));
  }
  const first = marks[0];
  const clear = () => {
    first?.removeEventListener("animationend", onEnd);
    restore.splice(0).forEach((undo) => undo());
  };
  const onEnd = (event: AnimationEvent) => {
    if (event.animationName === "docs-passage-fade") clear();
  };
  first?.addEventListener("animationend", onEnd);
  return { first, clear };
}

// Selecting the same result is an interaction even when Next keeps the current URL.
const passageSelected = "docs:passage-selected";

let pending: { path: string; hash: string; query: string; passage: string; expires: number } | undefined;

export function selectSearchPassage(item: SearchResultRecord, query: string) {
  const url = new URL(item.url, location.href);
  pending = {
    path: url.pathname.replace(/\/$/, ""),
    hash: url.hash,
    query: query.trim(),
    passage: plainText(item.hastContent).trim(),
    expires: performance.now() + 15000,
  };
  window.dispatchEvent(new Event(passageSelected));
}

export function SearchPassage({ path }: { path: string }) {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let marked: ReturnType<typeof markMatches> | undefined;
    let frame = 0;
    function show() {
      cancelAnimationFrame(frame);
      marked?.clear();
      const selection = pending;
      if (!selection || selection.path !== path.replace(/\/$/, "") || !selection.query || !selection.passage) return;
      const paint = () => {
        // The route, dialog exit and playground docs tab commit separately. Re-read
        // the live article each time, including after a streamed route swaps its DOM.
        if (pending !== selection || performance.now() >= selection.expires) return;
        const body = marker.current?.parentElement;
        // Anchorless playground hits are header descriptions; reading pages use their whole article.
        const root = selection.hash
          ? body
          : body?.closest("[data-view]")?.querySelector("header") ?? body?.closest("article") ?? body;
        if (location.hash === selection.hash && root?.getClientRects().length && !document.querySelector('[role="dialog"][data-state]')) {
          const ranges = locate(root, selection.passage, selection.query);
          if (ranges?.length) {
            marked = markMatches(root, ranges);
            marked.first?.scrollIntoView({ block: "center", behavior: "instant" });
          }
          // The destination has rendered. A fuzzy search hit may have no literal match.
          pending = undefined;
          return;
        }
        frame = requestAnimationFrame(paint);
      };
      frame = requestAnimationFrame(paint);
    }
    window.addEventListener(passageSelected, show);
    show();
    return () => {
      window.removeEventListener(passageSelected, show);
      cancelAnimationFrame(frame);
      marked?.clear();
    };
  }, [path]);

  return <span hidden ref={marker} />;
}
