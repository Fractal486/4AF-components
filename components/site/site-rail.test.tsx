import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SiteRail } from "./site-rail";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("fumadocs-ui/contexts/search", () => ({
  useSearchContext: () => ({ open: false, hotKey: [], setOpenSearch: vi.fn() }),
}));
vi.mock("fumadocs-ui/layouts/shared/slots/theme-switch", () => ({ ThemeSwitch: () => null }));

const nav = [
  { label: "Actions", items: [{ title: "Button", href: "/docs/button" }, { title: "Toggle", href: "/docs/toggle" }] },
  { label: "Fields", items: [{ title: "Input", href: "/docs/input" }] },
];

beforeEach(() => {
  vi.stubGlobal("CSS", { ...globalThis.CSS, supports: () => false, escape: (text: string) => text });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("uses the cached ruler across hovers and stops the lens at a heading", () => {
  const { container } = render(<SiteRail nav={nav} repository="/" />);
  const list = screen.getByRole("navigation", { name: "Site" });
  const button = screen.getByRole("link", { name: "Button" });
  const toggle = screen.getByRole("link", { name: "Toggle" });
  const input = screen.getByRole("link", { name: "Input" });
  const fields = container.querySelector<HTMLElement>('[data-group="Fields"]')!;
  const queries = vi.spyOn(list, "querySelectorAll");
  const closest = vi.spyOn(input, "closest");

  fireEvent.pointerOver(button);
  expect(button).toHaveAttribute("data-lit");
  expect(toggle.style.getPropertyValue("--lens-r0")).toBe("0.33");
  fireEvent.pointerOver(toggle);
  expect(button).not.toHaveAttribute("data-lit");
  expect(toggle.style.getPropertyValue("--lens-r0")).toBe("1");
  expect(fields.style.getPropertyValue("--lens-r0")).toBe("0.33");
  expect(fields.style.getPropertyValue("--lens-r2")).toBe("0");
  expect(input.style.getPropertyValue("--lens-r0")).toBe("0");
  fireEvent.pointerLeave(list);
  expect(toggle.style.getPropertyValue("--lens-r0")).toBe("0");
  expect(queries).not.toHaveBeenCalled();
  expect(closest).not.toHaveBeenCalled();
});

it("refreshes the ruler when a group remounts", async () => {
  const user = userEvent.setup();
  render(<SiteRail nav={nav} repository="/" />);
  const heading = screen.getByRole("button", { name: "Actions" });
  await user.click(heading);
  await waitFor(() => expect(screen.queryByRole("link", { name: "Toggle" })).toBeNull());
  await user.click(heading);
  const toggle = await screen.findByRole("link", { name: "Toggle" });
  await waitFor(() => expect(toggle.style.getPropertyValue("--lens-r0")).toBe("0"));
  fireEvent.pointerOver(toggle);
  expect(toggle).toHaveAttribute("data-lit");
});

it("keeps the overlay inside the rail and dismisses on Escape or an outside press", async () => {
  const user = userEvent.setup();
  render(<><SiteRail nav={nav} repository="/" overlay /><button>Outside</button></>);
  const trigger = screen.getByRole("button", { name: "Open navigation" });
  trigger.focus();
  await user.keyboard("{Enter}");
  const popup = await screen.findByRole("dialog", { name: "Navigation" });
  expect(trigger.closest("aside")).toContainElement(popup);
  expect(trigger).toHaveAttribute("aria-controls", popup.id);
  await waitFor(() => expect(screen.getByRole("button", { name: "Search" })).toHaveFocus());
  // Shortcut search has already handled this key by the time the popover sees it.
  const handled = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  handled.preventDefault();
  fireEvent(document, handled);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(popup.closest("[inert]")).not.toBeNull();

  await user.click(trigger);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  const outside = screen.getByRole("button", { name: "Outside" });
  await user.click(outside);
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(outside).toHaveFocus();
});
