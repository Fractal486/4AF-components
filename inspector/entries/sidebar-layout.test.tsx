import { fireEvent, render, screen } from "@testing-library/react";
import { initialValues } from "../schema";
import { DemoToolbarContext } from "../toolbar";
import { sidebarLayoutEntry } from "./sidebar-layout";

const defaults = initialValues(sidebarLayoutEntry.controls);
const renderWith = (values: Partial<typeof defaults> = {}) =>
  render(<>{sidebarLayoutEntry.render({ ...defaults, ...values })}</>);

describe("Sidebar Layout blueprint", () => {
  it("draws the layout with its default header", () => {
    renderWith();
    expect(document.querySelector("[data-slot=sidebar-trigger]")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Alerts" })).toBeInTheDocument();
    expect(document.querySelector('[data-slot="sidebar"]')).toHaveAttribute("data-variant", "sidebar");
  });

  it("wires every setting into the layout", async () => {
    renderWith({ layout: "split", variant: "inset", headerActions: false, collapseControl: false, detailRail: true });
    expect(document.querySelector("[data-slot=sidebar-trigger]")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Alerts" })).not.toBeInTheDocument();
    expect(document.querySelector('[data-slot="sidebar"][data-variant]')).toHaveAttribute("data-variant", "split-inset");
    // The detail panel portals in once the rail slot has committed.
    expect(await screen.findByRole("complementary", { name: "Details" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Details" }).parentElement).toHaveAttribute("data-slot", "sidebar-layout-rail");
  });

  it("toggles the window's sidebar from the playground toolbar, even without the header trigger", () => {
    const toolbar = document.createElement("div");
    document.body.append(toolbar);
    const demo = (values: Partial<typeof defaults>) => (
      <DemoToolbarContext value={toolbar}>{sidebarLayoutEntry.render({ ...defaults, ...values })}</DemoToolbarContext>
    );
    const { rerender } = render(demo({ collapseControl: false }));
    const toggle = screen.getByRole("button", { name: "Toggle the demo's sidebar" });
    expect(toolbar).toContainElement(toggle);
    const sidebar = () => document.querySelector('[data-slot="sidebar"][data-state]');
    expect(sidebar()).toHaveAttribute("data-state", "expanded");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(sidebar()).toHaveAttribute("data-state", "collapsed");
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    rerender(demo({ collapsible: "none" }));
    expect(screen.queryByRole("button", { name: "Toggle the demo's sidebar" })).toBeNull();
    toolbar.remove();
  });

  it("adds nothing outside the playground", () => {
    renderWith();
    expect(screen.queryByRole("button", { name: "Toggle the demo's sidebar" })).toBeNull();
  });
});
