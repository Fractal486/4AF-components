import { staggerNavigation } from "./navigation-reveal";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function measure(element: Element, top: number, height = 20) {
  return vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 100, height));
}

function delay(element: HTMLElement) {
  return element.style.getPropertyValue("--reveal-delay");
}

it("measures the rail once, only counts rows inside the scrollport, and spaces its turns evenly", () => {
  const rail = document.createElement("aside");
  rail.setAttribute("data-rail-overlay", "");
  rail.innerHTML = `
    <button data-rail-enter></button>
    <nav>
      <section><button data-rail-row data-rail-heading></button></section>
      <a data-rail-row></a>
      <a data-rail-row></a>
      <div data-rail-end></div>
    </nav>`;
  const nav = rail.querySelector("nav")!;
  const group = nav.querySelector("section")!;
  const search = rail.querySelector("button")!;
  const heading = group.querySelector("button")!;
  const clipped = nav.querySelector("a")!;
  const visible = nav.querySelector<HTMLAnchorElement>("a + a")!;
  const end = nav.querySelector("div")!;
  const reads = [
    measure(nav, 40, 80), measure(search, 10), measure(heading, 40),
    measure(clipped, 20), measure(visible, 60), measure(end, 120),
  ];
  const writes = vi.spyOn(CSSStyleDeclaration.prototype, "setProperty");

  staggerNavigation(rail);

  for (const read of reads) {
    expect(read).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledBefore(writes);
  }
  expect([search, group, heading, clipped, visible, end].map(delay))
    .toEqual(["0ms", "17.5ms", "", "34.9ms", "34.9ms", "52.4ms"]);
});

it("batches phone reveals, skips hidden rows and shares the active row's capped delay with its dot", () => {
  const menu = document.createElement("div");
  menu.innerHTML = '<i data-reveal data-menu-dot></i>' + '<a data-reveal></a>'.repeat(21);
  const dot = menu.querySelector("i")!;
  const rows = [...menu.querySelectorAll("a")];
  const active = rows.at(-1)!;
  active.setAttribute("data-menu-active", "");
  const reads = rows.map((row, index) => measure(row, (index - 1) * 20));
  const writes = vi.spyOn(CSSStyleDeclaration.prototype, "setProperty");

  staggerNavigation(menu);

  for (const read of reads) expect(read).toHaveBeenCalledBefore(writes);
  expect(rows.slice(0, 3).map(delay)).toEqual(["0ms", "60ms", "72ms"]);
  expect(delay(active)).toBe("276ms");
  expect(delay(dot)).toBe(delay(active));
});

it("clears previous delays without measuring on a reduced-motion reopening", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const rail = document.createElement("aside");
  rail.setAttribute("data-rail-overlay", "");
  rail.innerHTML = '<nav><a data-rail-row style="--reveal-delay: 18ms"></a></nav>';
  const read = vi.spyOn(Element.prototype, "getBoundingClientRect");

  staggerNavigation(rail);

  expect(read).not.toHaveBeenCalled();
  expect(delay(rail.querySelector("a")!)).toBe("0ms");
});
