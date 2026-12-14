import { render, screen } from "@testing-library/react";
import { copyButtonEntry } from "./copy-button";

describe("CopyButton inspector", () => {
  it("applies the selected button size when the label is enabled", () => {
    expect(copyButtonEntry.controls.size.options).toEqual([
      "xs",
      "sm",
      "md",
      "lg",
    ]);

    render(
      copyButtonEntry.render({
        variant: "outline",
        size: "lg",
        shape: "rectangular",
        icon: "merge",
        withLabel: true,
        greenOnSuccess: true,
        lazy: false,
        labelEffect: "characters",
      }),
    );

    const button = screen.getByRole("button", { name: "Copy command" });
    expect(button).toHaveAttribute("data-size", "lg");
    expect(button).toHaveClass("h-[38px]", "px-5");
  });

  it("keeps the selected size square when the label is disabled", () => {
    render(
      copyButtonEntry.render({
        variant: "outline",
        size: "lg",
        shape: "rectangular",
        icon: "merge",
        withLabel: false,
        greenOnSuccess: true,
        lazy: false,
        labelEffect: "characters",
      }),
    );

    const button = screen.getByRole("button", { name: "Copy" });
    expect(button).toHaveAttribute("data-size", "icon-lg");
    expect(button).toHaveClass("size-[38px]");
  });

  it("keeps the merging icon in merge mode, and runs a plain copy icon through Morph in morph mode", () => {
    const values = {
      variant: "outline", size: "md", shape: "rectangular", withLabel: false,
      greenOnSuccess: true, lazy: false, labelEffect: "characters",
    } as const;
    const { rerender } = render(copyButtonEntry.render({ ...values, icon: "merge" }));
    expect(document.querySelector("[data-slot=copy-icon]")).not.toBeNull();

    rerender(copyButtonEntry.render({ ...values, icon: "morph" }));
    expect(document.querySelector("[data-slot=copy-icon]")).toBeNull();
    expect(document.querySelector("svg.lucide-copy")).not.toBeNull();
  });
});
