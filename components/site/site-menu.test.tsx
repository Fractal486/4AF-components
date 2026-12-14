import type { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { useRef } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Sheet, SheetClose, SheetTitle, SheetTrigger } from "@/registry/ui/sheet/sheet";
import { SiteMenu } from "./site-menu";

function Navigation() {
  const actions = useRef<BaseDialog.Root.Actions | null>(null);
  const close = () => actions.current?.close();
  return (
    <Sheet actionsRef={actions}>
      <SheetTrigger>Open navigation</SheetTrigger>
      <SiteMenu onDismiss={close}>
        <SheetTitle>Navigation</SheetTitle>
        <SheetClose>Close navigation</SheetClose>
        <p>Empty space</p>
        <button data-reveal="" onClick={close}>Navigate</button>
      </SiteMenu>
    </Sheet>
  );
}

describe("site menu", () => {
  it("covers the screen with three progressive blur bands and staggers its parts", async () => {
    const user = userEvent.setup();
    render(<Navigation />);
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    const menu = screen.getByRole("dialog", { name: "Navigation" });

    expect(menu).toHaveClass("fixed", "inset-0");
    expect(menu).toHaveAttribute("data-site-menu");
    const bands = document.querySelectorAll<HTMLElement>("[data-site-menu-backdrop] [data-site-menu-blur]");
    expect(bands).toHaveLength(3);
    const radii = Array.from(bands, (band) => parseFloat(band.style.getPropertyValue("--blur")));
    expect(radii[0]).toBeLessThan(radii[1]!);
    expect(radii[1]).toBeLessThan(radii[2]!);
    expect(screen.getByRole("button", { name: "Navigate" }).style.getPropertyValue("--reveal-delay")).toMatch(/ms$/);
  });

  it.each(["Escape", "close button", "navigation", "empty space"])("closes on %s and restores focus", async (dismissal) => {
    const user = userEvent.setup();
    render(<Navigation />);
    const trigger = screen.getByRole("button", { name: "Open navigation" });
    await user.click(trigger);
    const menu = screen.getByRole("dialog", { name: "Navigation" });

    if (dismissal === "Escape") fireEvent.keyDown(menu, { key: "Escape" });
    else if (dismissal === "close button") fireEvent.click(screen.getByRole("button", { name: "Close navigation" }));
    else if (dismissal === "navigation") fireEvent.click(screen.getByRole("button", { name: "Navigate" }));
    else fireEvent.click(screen.getByText("Empty space"));

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
