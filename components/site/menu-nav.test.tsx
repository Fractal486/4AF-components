import { act, fireEvent, render, screen } from "@testing-library/react";
import { MenuNav } from "./menu-nav";

vi.mock("next/navigation", () => ({ usePathname: () => "/docs/button" }));

const NAV = [
  { items: [{ title: "Overview", href: "/" }] },
  { label: "Actions", items: [{ title: "Button", href: "/docs/button" }, { title: "Toggle", href: "/docs/toggle" }] },
];

describe("MenuNav", () => {
  // jsdom has no scrolling; the menu brings the current page into view on open.
  beforeAll(() => { Element.prototype.scrollIntoView = vi.fn(); });
  // Nor the Web Animations API, which flies the dot.
  beforeEach(() => { Element.prototype.animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation); });
  afterEach(() => { vi.useRealTimers(); });

  it("lists each labelled group as a section under an icon heading and marks the current page", () => {
    render(<MenuNav nav={NAV} />);

    // The overview is left to the brand in the bar.
    expect(screen.queryByRole("link", { name: /Home|Overview/ })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Actions" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Button" })).toHaveAttribute("data-reveal");
    // Only the section headings carry icons.
    expect(screen.getByRole("heading", { name: "Actions" }).querySelector("svg")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Button" }).querySelector("svg")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Button" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Toggle" })).not.toHaveAttribute("aria-current");
  });

  it("marks the current page with the dot and its label", () => {
    render(<MenuNav nav={NAV} />);

    expect(screen.getByRole("link", { name: "Button" })).toHaveAttribute("data-menu-active");
    expect(document.querySelector<HTMLElement>("[data-menu-dot]")?.style.visibility).toBe("visible");
  });

  it("flies the dot to a tapped page, then reports the navigation so the menu can close", () => {
    vi.useFakeTimers();
    const onNavigate = vi.fn();
    render(<MenuNav nav={NAV} onNavigate={onNavigate} />);
    const toggle = screen.getByRole("link", { name: "Toggle" });

    fireEvent.click(toggle);
    expect(Element.prototype.animate).toHaveBeenCalledOnce();
    expect(onNavigate).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1000));
    expect(toggle).toHaveAttribute("data-menu-active");
    expect(toggle).toHaveAttribute("data-menu-landed");
    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it("closes at once on the current page", () => {
    const onNavigate = vi.fn();
    render(<MenuNav nav={NAV} onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole("link", { name: "Button" }));
    expect(onNavigate).toHaveBeenCalledOnce();
  });
});
