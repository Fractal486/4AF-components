import { act, render, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { useMediaQuery } from "./use-media-query";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function queryList(matches: boolean) {
  return Object.assign(new EventTarget(), { matches });
}

it("hydrates with the server snapshot and then follows the client query", () => {
  const media = queryList(false);
  vi.stubGlobal("matchMedia", () => media);
  function Probe() {
    const matches = useMediaQuery("(min-width: 1024px)", true);
    return <span>{matches ? "wide" : "narrow"}</span>;
  }

  const container = document.createElement("div");
  container.innerHTML = renderToString(<Probe />);
  expect(container).toHaveTextContent("wide");
  render(<Probe />, { container, hydrate: true });
  expect(container).toHaveTextContent("narrow");
  act(() => {
    media.matches = true;
    media.dispatchEvent(new Event("change"));
  });
  expect(container).toHaveTextContent("wide");
});

it("keeps a single listener until the query changes and releases it on unmount", () => {
  const first = queryList(false);
  const second = queryList(true);
  const add = vi.spyOn(first, "addEventListener");
  const remove = vi.spyOn(first, "removeEventListener");
  const cleanup = vi.spyOn(second, "removeEventListener");
  vi.stubGlobal("matchMedia", (query: string) => query === "screen" ? first : second);
  const { result, rerender, unmount } = renderHook(query => useMediaQuery(query, false), { initialProps: "screen" });
  rerender("screen");
  expect(result.current).toBe(false);
  expect(add).toHaveBeenCalledOnce();
  expect(remove).not.toHaveBeenCalled();
  rerender("print");
  expect(remove).toHaveBeenCalledWith("change", add.mock.calls[0]![1]);
  expect(result.current).toBe(true);
  unmount();
  expect(cleanup).toHaveBeenCalledOnce();
});

it("keeps the supplied fallback without matchMedia, including non-boolean snapshots", () => {
  vi.stubGlobal("matchMedia", undefined);
  const { result } = renderHook(() => useMediaQuery("(resolution: 2dppx)", 1, () => 2));
  expect(result.current).toBe(1);
});
