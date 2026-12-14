import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { vi } from "vitest";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectSortTrigger,
  SelectSub,
  SelectSubContent,
  SelectSubTrigger,
  SelectTrigger,
  SelectValue,
  useSelectSearch,
} from "./select";

const FRUITS = {
  apple: "Apple",
  banana: "Banana",
  mango: "Mango",
} as const;

function FruitOptions() {
  return (
    <SelectContent>
      <SelectItem value="apple">Apple</SelectItem>
      <SelectItem value="banana">Banana</SelectItem>
      <SelectItem value="mango">Mango</SelectItem>
    </SelectContent>
  );
}

describe("Base UI Select", () => {
  it("preserves a single value's label, placeholder and custom children on a replacement element", () => {
    const example = (value: string | null, children?: React.ReactNode) => (
      <Select value={value} items={FRUITS}>
        <SelectTrigger aria-label="Fruit">
          <SelectValue render={<em data-testid="value" />} placeholder="Pick fruit">{children}</SelectValue>
        </SelectTrigger>
      </Select>
    );
    const { rerender } = render(example("banana"));
    expect(screen.getByTestId("value")).toHaveTextContent("Banana");
    rerender(example(null));
    expect(screen.getByTestId("value")).toHaveTextContent("Pick fruit");
    rerender(example("banana", "My label"));
    expect(screen.getByTestId("value")).toHaveTextContent("My label");
  });

  it("uses ID equality for the opening row and the closed trigger's icon", async () => {
    const options = [{ id: 1 }, { id: 2 }];
    const user = userEvent.setup();
    render(<Select value={{ id: 2 }} isItemEqualToValue={(item, value) => item.id === value.id}
      itemToStringLabel={(item) => String(item.id)}
      items={options.map((value) => ({ value, label: String(value.id), icon: <span data-testid={`icon-${value.id}`} /> }))}>
      <SelectTrigger aria-label="Choice"><SelectValue /></SelectTrigger>
      <SelectContent>
        {options.map((item) => <SelectItem key={item.id} value={item}>{String(item.id)}</SelectItem>)}
      </SelectContent>
    </Select>);
    const trigger = screen.getByRole("combobox", { name: "Choice" });
    expect(trigger).toContainElement(screen.getByTestId("icon-2"));
    await user.click(trigger);
    const second = await screen.findByRole("option", { name: "2" });
    await waitFor(() => expect(second).toHaveAttribute("data-panel-active"));
    expect(second).toHaveAttribute("aria-selected", "true");
  });

  it("matches refreshed nested values for chip labels, counts, focus and deselection", async () => {
    const options = [{ id: "one" }, { id: "two" }];
    const user = userEvent.setup();
    const changed = vi.fn();
    render(<Select multiple defaultValue={[{ id: "two" }]} onValueChange={changed}
      isItemEqualToValue={(item, value) => item.id.toLowerCase() === value.id.toLowerCase()}
      items={options.map((value) => ({ value, label: `Choice ${value.id}` }))}>
      <SelectSortTrigger aria-label="Choices" />
      <SelectContent><SelectSub><SelectSubTrigger>More</SelectSubTrigger>
        <SelectSubContent>
          {options.map((item) => <SelectItem key={item.id} value={item}>Choice {item.id}</SelectItem>)}
        </SelectSubContent>
      </SelectSub></SelectContent>
    </Select>);
    const trigger = screen.getByRole("combobox", { name: "Choices" });
    expect(trigger).toHaveTextContent("Choice two");
    await user.click(trigger);
    const sub = await screen.findByRole("option", { name: "More" });
    expect(sub).toHaveAttribute("data-selected-count", "1");
    await user.click(sub);
    const second = await screen.findByRole("option", { name: "Choice two" });
    await waitFor(() => expect(second).toHaveFocus());
    expect(second).toHaveAttribute("aria-selected", "true");
    await user.click(second);
    expect(changed).toHaveBeenCalledWith([], expect.anything());
  });

  it.each(["enable", "label", "insert", "reorder"])("offers the first DOM row after an option %s", async (change) => {
    const user = userEvent.setup();
    function Example({ updated = false, open = true }: { updated?: boolean; open?: boolean }) {
      const rows = change === "insert" && !updated ? ["b"]
        : change === "reorder" && !updated ? ["b", "a"] : ["a", "b"];
      return (
        <Select open={open}>
          <SelectTrigger aria-label="Pick" />
          <SelectContent searchable>
            {rows.map((value) => (
              <SelectItem key={value} value={value} disabled={value === "a" && change === "enable" && !updated}>
                {value === "a" ? (change === "label" && updated ? "Alpha updated" : "Alpha") : "Beta"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    const { rerender } = render(<Example />);
    await screen.findByRole("option", { name: "Beta" });
    rerender(<Example updated />);
    const first = await screen.findByRole("option", { name: /^Alpha/ });
    await user.type(screen.getByRole("textbox", { name: "Search options" }), "a");
    await waitFor(() => expect(first).toHaveAttribute("data-panel-active"));
    expect(screen.getByRole("option", { name: "Beta" })).not.toHaveAttribute("data-panel-active");
    // Reopening without a query must use the same DOM order.
    rerender(<Example updated open={false} />);
    rerender(<Example updated />);
    await waitFor(() => expect(screen.getByRole("option", { name: /^Alpha/ })).toHaveAttribute("data-panel-active"));
  });

  it("lets a plain panel's row go dormant when the pointer leaves, then resumes from it", async () => {
    const user = userEvent.setup();
    render(
      <Select items={FRUITS}>
        <SelectTrigger aria-label="Fruit" />
        <FruitOptions />
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    const banana = await screen.findByRole("option", { name: "Banana" });
    await user.hover(banana);
    await waitFor(() => expect(banana).toHaveAttribute("data-panel-active"));

    // Leaving stops the paint, as a hover would, but the row is still the one to resume from.
    await user.hover(screen.getByRole("combobox", { name: "Fruit" }));
    await waitFor(() => expect(banana).toHaveAttribute("data-panel-dormant"));
    expect(banana).toHaveAttribute("data-panel-active");

    await user.keyboard("{ArrowDown}");
    const mango = screen.getByRole("option", { name: "Mango" });
    await waitFor(() => expect(mango).toHaveFocus());
    expect(mango).toHaveAttribute("data-panel-active");
    expect(mango).not.toHaveAttribute("data-panel-dormant");
  });

  it("keeps a searchable panel's row lit when the pointer leaves", async () => {
    const user = userEvent.setup();
    render(
      <Select items={FRUITS}>
        <SelectTrigger aria-label="Fruit" />
        <SelectContent searchable>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    const banana = await screen.findByRole("option", { name: "Banana" });
    await user.hover(banana);
    await waitFor(() => expect(banana).toHaveAttribute("data-panel-active"));
    await user.hover(screen.getByRole("combobox", { name: "Fruit" }));
    expect(banana).toHaveAttribute("data-panel-active");
    expect(banana).not.toHaveAttribute("data-panel-dormant");
  });

  it.each([false, true])("lets an uncontrolled selection reject Clear (multiple=%s)", async (multiple) => {
    const user = userEvent.setup();
    const onValueChange = vi.fn((_value, details) => details.cancel());
    render(
      <Select multiple={multiple} items={FRUITS} defaultValue={multiple ? ["banana"] : "banana"} onValueChange={onValueChange}>
        <SelectTrigger aria-label="Fruit"><SelectValue /></SelectTrigger>
        <SelectContent clearable><SelectItem value="banana">Banana</SelectItem></SelectContent>
      </Select>,
    );
    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    const clear = await screen.findByRole("button", { name: "Clear" });
    await user.click(clear);
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith(multiple ? [] : null, expect.objectContaining({
      reason: "none", event: expect.objectContaining({ type: "click" }), trigger: clear, isCanceled: true,
    }));
    expect(screen.getByRole("option", { name: "Banana" })).toHaveAttribute("aria-selected", "true");
    expect(clear).toBeEnabled();
    expect(screen.getByRole("combobox", { name: "Fruit" })).toHaveTextContent(multiple ? "1 selected" : "Banana");
  });

  it.each([false, true])("lets the controlled owner accept or reject Clear (multiple=%s)", async (multiple) => {
    const user = userEvent.setup();
    let reject = true;
    function Example() {
      const [value, setValue] = useState<string | string[] | null>(multiple ? ["banana"] : "banana");
      return (
        <Select multiple={multiple} items={FRUITS} value={value} onValueChange={(next, details) => {
          if (reject) details.cancel();
          else setValue(next);
        }}>
          <SelectTrigger aria-label="Fruit"><SelectValue placeholder="Pick fruit" /></SelectTrigger>
          <SelectContent clearable><SelectItem value="banana">Banana</SelectItem></SelectContent>
        </Select>
      );
    }
    render(<Example />);
    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    await user.click(trigger);
    const clear = await screen.findByRole("button", { name: "Clear" });
    await user.click(clear);
    expect(trigger).toHaveTextContent(multiple ? "1 selected" : "Banana");
    expect(clear).toBeEnabled();
    reject = false;
    await user.click(clear);
    expect(trigger).toHaveTextContent("Pick fruit");
    expect(clear).toBeDisabled();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  it("preserves a canceled choice and reopens on the accepted selection", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn((_value, details) => details.cancel());
    render(
      <Select items={FRUITS} defaultValue="apple" onValueChange={onValueChange}>
        <SelectTrigger aria-label="Fruit"><SelectValue /></SelectTrigger>
        <FruitOptions />
      </Select>,
    );
    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "Banana" }));
    expect(onValueChange).toHaveBeenCalledWith("banana", expect.anything());
    expect(trigger).toHaveTextContent("Apple");
    await user.keyboard("{Escape}");
    await user.click(trigger);
    const apple = await screen.findByRole("option", { name: "Apple" });
    await waitFor(() => expect(apple).toHaveAttribute("data-panel-active"));
    expect(apple).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: "Banana" })).toHaveAttribute("aria-selected", "false");
  });

  it.each(["empty", "selected", "filter", "all-disabled"])("skips disabled activation candidates with %s selection", async (mode) => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <Select items={FRUITS} defaultValue={mode === "selected" ? "apple" : mode === "filter" ? "mango" : undefined} onValueChange={onValueChange}>
        <SelectTrigger aria-label="Fruit"><SelectValue placeholder="Pick a fruit" /></SelectTrigger>
        <SelectContent searchable>
          <SelectItem value="apple" disabled>Apple</SelectItem>
          <SelectItem value="banana" disabled={mode === "all-disabled"}>Banana</SelectItem>
          <SelectItem value="mango" disabled={mode === "all-disabled"}>Mango</SelectItem>
        </SelectContent>
      </Select>,
    );
    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    const search = await screen.findByRole("textbox", { name: "Search options" });
    if (mode === "filter" || mode === "all-disabled") await user.type(search, "a");
    const apple = screen.getByRole("option", { name: "Apple" });
    await waitFor(() => expect(apple).toBeVisible());
    expect(apple).not.toHaveAttribute("data-panel-active");
    if (mode === "all-disabled") {
      expect(screen.getAllByRole("option")).toHaveLength(3);
      expect(document.querySelector('[role="option"][data-panel-active]')).toBeNull();
    } else {
      await waitFor(() => expect(screen.getByRole("option", { name: "Banana" })).toHaveAttribute("data-panel-active"));
    }
    await user.keyboard("{Enter}");
    if (mode === "all-disabled") expect(onValueChange).not.toHaveBeenCalled();
    else expect(onValueChange).toHaveBeenCalledWith("banana", expect.anything());
  });

  it("uses the shared 24px xs geometry for the trigger and option rows", async () => {
    const user = userEvent.setup();
    render(
      <Select items={FRUITS} size="xs">
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    expect(trigger).toHaveClass("h-6", "rounded-[6px]");

    await user.click(trigger);
    const option = await screen.findByRole("option", { name: "Apple" });
    expect(option).toHaveClass("h-6", "min-h-6", "py-1", "text-xs");
    expect(option).not.toHaveClass("min-h-[30px]");
  });

  it("uses the 24px xs geometry for the sort trigger", () => {
    render(
      <Select items={FRUITS} size="xs">
        <SelectSortTrigger label="Sort" aria-label="Sort fruit" />
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Sort fruit" });
    expect(trigger).toHaveClass("h-6", "px-2.5", "rounded-[6px]");
    expect(trigger.lastElementChild?.querySelector("svg")).toHaveClass("size-3.5");
  });

  it("squares the sort trigger once it is only a glyph", () => {
    // The padded chip is sized for text: a lone glyph in it comes out 38x30, which reads
    // as a mistake in the row of 30x30 icon buttons a toolbar chip stands in.
    render(
      <Select items={FRUITS}>
        <SelectSortTrigger icon={<span>@</span>} showValue={false} aria-label="Sort fruit" />
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Sort fruit" });
    expect(trigger).toHaveClass("size-[30px]", "justify-center", "px-0");
    expect(trigger).not.toHaveClass("px-3");
  });

  it("keeps the padded chip as soon as there is anything to read", () => {
    render(
      <Select items={FRUITS}>
        <SelectSortTrigger icon={<span>@</span>} label="Sort" aria-label="Sort fruit" />
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Sort fruit" });
    expect(trigger).toHaveClass("h-[30px]", "px-3");
    expect(trigger).not.toHaveClass("size-[30px]");
  });

  it("uses the shared 30px/34px scale for the trigger and option rows", async () => {
    const user = userEvent.setup();
    render(
      <Select items={FRUITS} size="md">
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    expect(trigger).toHaveClass("h-[34px]", "rounded-[8px]");
    await user.click(trigger);
    expect(await screen.findByRole("option", { name: "Apple" })).toHaveClass("min-h-[34px]");
  });

  it("renders the plain trigger as a transparent label and chevron", () => {
    render(
      <Select items={FRUITS} defaultValue="banana">
        <SelectTrigger variant="plain" aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    expect(trigger).toHaveAttribute("data-variant", "plain");
    expect(trigger).toHaveClass("w-auto", "justify-start", "gap-1.5", "border-0", "bg-transparent", "px-0");
    expect(trigger).not.toHaveClass("bg-surface", "border-border");
    expect(trigger).toHaveTextContent("Banana");
    expect(trigger.querySelector("svg")).toBeInTheDocument();
  });

  it("renders an optional dimmed label before the selected value", () => {
    render(
      <Select items={FRUITS} defaultValue="banana">
        <SelectTrigger label="Fruit" aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    const label = trigger.querySelector('[data-slot="select-label"]');
    expect(trigger).toHaveTextContent("Fruit: Banana");
    expect(label).toHaveTextContent("Fruit:");
    expect(label).toHaveClass("text-muted-foreground");
  });

  it("borders the open default trigger in Input's focus tone, without the outer ring", () => {
    render(
      <>
        <Select items={FRUITS}>
          <SelectTrigger aria-label="Neutral fruit" />
          <FruitOptions />
        </Select>
        <Select items={FRUITS}>
          <SelectTrigger aria-label="Accent fruit" tone="accent" />
          <FruitOptions />
        </Select>
      </>,
    );

    const neutral = screen.getByRole("combobox", { name: "Neutral fruit" });
    const accent = screen.getByRole("combobox", { name: "Accent fruit" });
    expect(neutral).toHaveAttribute("data-tone", "neutral");
    expect(neutral.className).toContain("data-[popup-open]:border-[oklch(0.719_0_0)]");
    expect(neutral.className).not.toContain("data-[popup-open]:shadow-");
    expect(accent.className).toContain("data-[popup-open]:border-ring");
    expect(accent.className).not.toContain("data-[popup-open]:ring-");
  });

  it("renders ghost triggers with default geometry and Button ghost colors", () => {
    render(
      <Select items={FRUITS}>
        <SelectSortTrigger
          variant="ghost"
          icon={<span data-testid="ghost-sort-icon" />}
          label="Sort"
          aria-label="Sort fruit"
        />
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Sort fruit" });
    expect(trigger).toHaveAttribute("data-variant", "ghost");
    expect(trigger).toHaveClass(
      "gap-2",
      "border-transparent",
      "bg-transparent",
      "text-muted-foreground",
      "hover:bg-muted",
      "hover:text-foreground",
    );
    expect(trigger).not.toHaveClass("gap-1.5", "border-0", "px-0");
    expect(screen.getByTestId("ghost-sort-icon").parentElement).toBe(trigger.firstElementChild);
    expect(trigger.lastElementChild).toHaveClass("shrink-0");
    expect(trigger.lastElementChild).not.toHaveClass("order-3");
  });

  it("keeps the sort icon leading and puts the chevron after the label", () => {
    render(
      <Select items={FRUITS} defaultValue="banana">
        <SelectSortTrigger
          variant="plain"
          icon={<span data-testid="sort-icon" />}
          label="Sort"
          aria-label="Sort fruit"
        />
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Sort fruit" });
    expect(trigger).toHaveAttribute("data-variant", "plain");
    expect(trigger).toHaveClass("border-0", "bg-transparent", "px-0");
    expect(trigger).not.toHaveClass("bg-muted", "border-border");
    const sortIcon = screen.getByTestId("sort-icon").parentElement;
    expect(sortIcon).toBe(trigger.firstElementChild);
    expect(screen.getByText("Sort").parentElement).not.toHaveClass("order-1");
    expect(sortIcon).not.toHaveClass("order-2");
    expect(trigger.lastElementChild).toHaveClass("order-3");
  });

  it("sizes a plain panel to its longest option and check slot by default", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Select items={FRUITS} defaultValue="banana">
        <SelectTrigger variant="plain" aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    await screen.findByRole("option", { name: "Mango" });

    // `w-max` lets the rows establish the panel width. Each row reserves its trailing check
    // slot, so the widest label determines the visible box, never narrower than 200px.
    expect(container.ownerDocument.querySelector('[data-slot="select-content-positioner"]')).toHaveClass(
      "w-max",
      "min-w-50",
    );
  });

  it("keeps a field panel at least the trigger's width and grows it to the longest row", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Select items={FRUITS} defaultValue="banana">
        <SelectTrigger aria-label="Fruit">
          <SelectValue />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    await screen.findByRole("option", { name: "Mango" });

    expect(container.ownerDocument.querySelector('[data-slot="select-content-positioner"]')).toHaveClass(
      "w-max",
      "min-w-(--anchor-width)",
      "max-w-(--available-width)",
    );
  });

  it("uses content width for a plain sort panel by default", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Select items={FRUITS} defaultValue="banana">
        <SelectSortTrigger variant="plain" label="Sort" aria-label="Sort fruit" />
        <FruitOptions />
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Sort fruit" }));
    await screen.findByRole("option", { name: "Mango" });

    expect(container.ownerDocument.querySelector('[data-slot="select-content-positioner"]')).toHaveClass(
      "w-max",
    );
  });

  it("dashes an unset outline-ghost sort trigger and restores its shadow edge once set", () => {
    const { rerender } = render(
      <Select items={FRUITS} value={null}>
        <SelectSortTrigger variant="outline-ghost" label="Sort" aria-label="Sort fruit" />
        <FruitOptions />
      </Select>,
    );
    const trigger = screen.getByRole("combobox", { name: "Sort fruit" });
    expect(trigger).toHaveClass("border-dashed", "border-border-strong", "shadow-none");
    expect(trigger).not.toHaveClass("shadow-border");

    rerender(
      <Select items={FRUITS} value="banana">
        <SelectSortTrigger variant="outline-ghost" label="Sort" aria-label="Sort fruit" />
        <FruitOptions />
      </Select>,
    );
    expect(trigger).toHaveClass("shadow-border", "border-transparent", "bg-transparent");
    expect(trigger).not.toHaveClass("border-dashed");
  });

  it("renders a presentational separator without adding a selectable option", async () => {
    const user = userEvent.setup();

    render(
      <Select items={FRUITS}>
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectSeparator />
          <SelectItem value="banana">Banana</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));

    await screen.findByRole("option", { name: "Apple" });
    const separator = document.querySelector<HTMLElement>('[data-slot="select-separator"]')!;
    expect(separator).toHaveAttribute("data-slot", "select-separator");
    expect(separator).toHaveAttribute("role", "presentation");
    expect(separator).toHaveAttribute("data-orientation", "horizontal");
    expect(screen.getAllByRole("option")).toHaveLength(2);

    await user.click(screen.getByRole("option", { name: "Banana" }));
    expect(screen.getByRole("combobox", { name: "Fruit" })).toHaveTextContent("Banana");
  });

  it("moves the row highlight exclusively to the xs ghost clear footer on hover", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Select multiple size="md" items={FRUITS} defaultValue={["banana"]} onValueChange={onValueChange}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent clearable>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruits" });
    await user.click(trigger);

    const clearButton = await screen.findByRole("button", { name: "Clear" });
    const separator = document.querySelector<HTMLElement>('[data-slot="select-separator"]')!;
    const apple = screen.getByRole("option", { name: "Apple" });
    expect(clearButton).toHaveAttribute("data-variant", "ghost");
    expect(clearButton).toHaveAttribute("data-size", "xs");
    expect(clearButton).toHaveClass("h-6");
    expect(clearButton).not.toHaveClass("min-h-[34px]");
    expect(clearButton).toHaveClass("text-muted-foreground", "hover:bg-muted");
    // Drawn as a border, like the panel's other rules: a one-pixel filled box lands
    // wherever the box lands and reads heavier than the border it sits opposite.
    expect(separator).toHaveClass("mx-0", "my-0", "w-full", "border-t", "h-0");
    expect(separator).not.toHaveClass("bg-border");
    expect(separator.nextElementSibling?.contains(clearButton)).toBe(true);

    await user.hover(apple);
    await waitFor(() => expect(apple).toHaveAttribute("data-panel-active"));

    await user.hover(clearButton);
    await waitFor(() => expect(clearButton).toHaveAttribute("data-panel-active"));
    expect(clearButton).toHaveFocus();
    expect(
      screen.getAllByRole("option").every((option) => !option.hasAttribute("data-panel-active")),
    ).toBe(true);
    expect(apple).not.toHaveClass("data-[highlighted]:bg-muted");

    await user.click(clearButton);
    await waitFor(() => expect(onValueChange).toHaveBeenLastCalledWith([], expect.objectContaining({ isCanceled: false })));
    expect(clearButton).toBeDisabled();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  it("lays caller footer actions beside the clear, and closes on one unless it says not to", async () => {
    const user = userEvent.setup();
    const onArchive = vi.fn();

    render(
      <Select multiple items={FRUITS} defaultValue={["banana"]}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent
          clearable
          footerActions={[
            { key: "archive", label: "Archive", checked: true, onSelect: onArchive },
          ]}
        >
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruits" });
    await user.click(trigger);

    const archive = await screen.findByRole("button", { name: /Archive/ });
    const clearButton = screen.getByRole("button", { name: "Clear" });
    // The caller's action first, then the shorthand it was mixed into, sharing one row.
    expect(archive.parentElement).toBe(clearButton.parentElement);
    expect(archive.parentElement).toHaveClass("flex");
    expect(archive).toHaveAttribute("data-variant", "ghost");
    expect(archive).toHaveAttribute("data-size", "xs");

    // The same active mark the clear takes, so the panel never paints two highlights.
    const apple = screen.getByRole("option", { name: "Apple" });
    await user.hover(apple);
    await waitFor(() => { expect(apple).toHaveAttribute("data-panel-active"); });
    await user.hover(archive);
    await waitFor(() => { expect(archive).toHaveAttribute("data-panel-active"); });
    expect(apple).not.toHaveAttribute("data-panel-active");
    expect(clearButton).not.toHaveAttribute("data-panel-active");

    // An action is a decision, so it closes the panel the way picking a row does; the
    // clear keeps it open, because clearing is something you might follow with a choice.
    await user.click(archive);
    expect(onArchive).toHaveBeenCalledTimes(1);
    await waitFor(() => { expect(trigger).toHaveAttribute("aria-expanded", "false"); });
  });

  it.each([false, true])("reaches the footer with the arrow keys (searchable: %s)", async (searchable) => {
    const user = userEvent.setup();
    const onArchive = vi.fn();

    render(
      <Select multiple items={FRUITS} defaultValue={["banana"]}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent
          searchable={searchable}
          clearable
          footerActions={[{ key: "archive", label: "Archive", onSelect: onArchive }]}
        >
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruits" }));
    const banana = await screen.findByRole("option", { name: "Banana" });
    if (searchable) {
      await user.keyboard("{ArrowDown}{ArrowDown}");
    }
    await waitFor(() => expect(banana).toHaveFocus());

    // ↓ off the last row lands on the first footer button, which takes the active mark.
    await user.keyboard("{ArrowDown}");
    const archive = screen.getByRole("button", { name: "Archive" });
    const clear = screen.getByRole("button", { name: "Clear" });
    expect(archive).toHaveFocus();
    expect(archive).toHaveAttribute("data-panel-active");
    // The fill is the highlight, as on a row; no focus ring.
    expect(archive).toHaveClass("focus-visible:ring-0");
    // Base UI keeps its highlight on the row focus left; rows rest so it doesn't paint.
    for (const option of screen.getAllByRole("option")) {
      expect(option).not.toHaveAttribute("data-panel-active");
      expect(option).toHaveAttribute("data-panel-dormant");
    }

    // ←/→ move along the footer; ↓ stays put there.
    await user.keyboard("{ArrowRight}");
    expect(clear).toHaveFocus();
    expect(clear).toHaveAttribute("data-panel-active");
    await user.keyboard("{ArrowDown}");
    expect(clear).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(archive).toHaveFocus();

    // ↑ returns to the last row.
    await user.keyboard("{ArrowUp}");
    await waitFor(() => expect(banana).toHaveFocus());
    expect(banana).toHaveAttribute("data-panel-active");

    // Enter on a footer button runs it rather than toggling an option.
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onArchive).toHaveBeenCalledTimes(1);
  });

  it("survives an option whose label and icon are rebuilt on every render", async () => {
    // A row written as `Create {query}`, or with an `<Icon />` inline, hands the item a
    // fresh node every render. Registering those by identity used to re-run forever: the
    // cleanup deleted the entry, the registration put it back, and the provider re-rendered
    // into another fresh node — the panel hung on the first keystroke.
    const user = userEvent.setup();
    let commits = 0;

    function LiveRow() {
      const { query } = useSelectSearch();
      // Counted in an effect rather than during render: a loop is unbounded *commits*,
      // and throwing from here is what stops the run instead of hanging it.
      useEffect(() => {
        commits += 1;
        if (commits > 200) throw new Error("select re-rendered without settling");
      });
      if (!query) return null;
      return (
        <SelectItem value="live" searchValue={query} icon={<Check />}>
          Create {query}
        </SelectItem>
      );
    }

    render(
      <Select multiple items={FRUITS}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent searchable>
          <LiveRow />
          <SelectItem value="apple">Apple</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruits" }));
    await screen.findByRole("listbox");
    commits = 0;
    await user.type(screen.getByRole("textbox", { name: "Search options" }), "kiwi");

    expect(await screen.findByRole("option", { name: /Create kiwi/ })).toBeVisible();
    expect(commits).toBeLessThan(50);
  });

  it("drops the indicator on a row that acts rather than selects", async () => {
    const user = userEvent.setup();

    render(
      <Select multiple items={FRUITS} defaultValue={["banana"]}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="new" indicator={false}>
            Create a fruit
          </SelectItem>
          <SelectItem value="apple">Apple</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruits" }));

    // A check on a row that never stays selected is a promise the row cannot keep.
    const action = await screen.findByRole("option", { name: "Create a fruit" });
    expect(action.querySelector("[data-slot=select-item-check]")).toBeNull();
    expect(screen.getByRole("option", { name: "Apple" }).querySelector("[data-slot=select-item-check]")).not.toBeNull();
  });

  it("never flashes the empty state while a row tracks what is being typed", async () => {
    // A "Create …" row registers its searchable text from an effect, so for one commit it
    // is registered under the previous keystroke. The panel used to read that as "nothing
    // matches" and swap the list for the empty message — once per character typed.
    const user = userEvent.setup();

    function LiveRow() {
      const { query } = useSelectSearch();
      if (!query) return null;
      return (
        <SelectItem value={query} searchValue={query} indicator={false}>
          Create {query}
        </SelectItem>
      );
    }

    render(
      <Select multiple items={FRUITS}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent searchable emptyMessage="Nothing matches">
          <LiveRow />
          <SelectItem value="apple">Apple</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruits" }));
    await screen.findByRole("listbox");

    // Read from the records, not from the live DOM: the callback is a microtask, and by
    // the time it runs the next commit has already put the list back — which is precisely
    // what makes this a flash rather than a state anyone can assert on afterwards.
    let flashes = 0;
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.textContent?.includes("Nothing matches")) flashes += 1;
        }
      }
    });
    observer.observe(document.body, { attributes: true, childList: true, subtree: true });

    await user.type(screen.getByRole("textbox", { name: "Search options" }), "kiwi");
    observer.disconnect();

    expect(flashes).toBe(0);
    expect(await screen.findByRole("option", { name: /Create kiwi/ })).toBeVisible();
  });

  it("keeps the empty state up while a query that matches nothing grows", async () => {
    // The mirror of the test above. Waiting for the option registry is right for *entering*
    // the empty state and wrong for staying in it: every further keystroke over an already
    // empty list made the latch stale again, so the panel dropped the message, unhid an
    // empty list and took it back on the next commit. One height change per character, and
    // on a panel that opens upward that reads as the whole thing flipping under the caret.
    const user = userEvent.setup();

    render(
      <Select multiple items={FRUITS}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent searchable emptyMessage="Nothing matches">
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruits" }));
    const field = await screen.findByRole("textbox", { name: "Search options" });

    await user.type(field, "k");
    await waitFor(() => { expect(screen.getByText("Nothing matches")).toBeVisible(); });

    // Same records-not-DOM reading as above: the removal and its undo land in the same
    // microtask, so afterwards the panel looks settled either way.
    let removals = 0;
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (node.textContent?.includes("Nothing matches")) removals += 1;
        }
      }
    });
    observer.observe(document.body, { attributes: true, childList: true, subtree: true });

    await user.type(field, "iwi");
    observer.disconnect();

    expect(removals).toBe(0);
    expect(screen.getByText("Nothing matches")).toBeVisible();
  });

  it("says so when a searchable panel has no options at all", async () => {
    // Two ways of having nothing — a query that ruled everything out, and a list that was
    // empty to begin with — read the same to someone looking at the panel.
    const user = userEvent.setup();

    render(
      <Select multiple items={{}}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent searchable emptyMessage="Nothing here yet" />
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruits" }));

    // Retried, not asserted once on the first appearance: the popup fades in, so the node
    // is in the document a frame or two before it is visible.
    await waitFor(() => { expect(screen.getByText("Nothing here yet")).toBeVisible(); });
  });

  it("marks a hovered footer button without taking the caret out of the search field", async () => {
    const user = userEvent.setup();

    render(
      <Select multiple items={FRUITS} defaultValue={["banana"]}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent
          searchable
          clearable
          footerActions={[{ key: "archive", label: "Archive", onSelect: () => undefined }]}
        >
          <SelectItem value="apple">Apple</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruits" }));
    const input = await screen.findByRole("textbox", { name: "Search options" });
    await user.type(input, "ap");

    const archive = screen.getByRole("button", { name: "Archive" });
    await user.hover(archive);

    // The mark moves; focus does not. Taking it would paint a focus ring on the button as
    // well, because the browser reads a programmatic focus as keyboard-driven when the last
    // thing the reader did was type — and it would strand the caret mid-word.
    await waitFor(() => { expect(archive).toHaveAttribute("data-panel-active"); });
    expect(archive).not.toHaveFocus();
    expect(input).toHaveFocus();
  });

  it("keeps the original single-select close-on-choice behaviour", async () => {
    const user = userEvent.setup();

    render(
      <Select items={FRUITS} defaultValue="banana">
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    await user.click(trigger);
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "true"));
    await user.click(screen.getByRole("option", { name: "Apple" }));

    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
    expect(trigger).toHaveTextContent("Apple");
  });

  it("opens a nested panel and commits its options through the outer select", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Select
        items={FRUITS}
        onValueChange={onValueChange}
        defaultValue="apple"
      >
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectSub>
            <SelectSubTrigger>More fruit</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="banana">Banana</SelectItem>
              <SelectItem value="mango">Mango</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    await user.click(trigger);
    const subTrigger = await screen.findByRole("option", { name: "More fruit" });
    await user.click(subTrigger);

    const subContent = await waitFor(() => {
      const content = document.querySelector<HTMLElement>('[data-slot="select-sub-content"]');
      expect(content).not.toBeNull();
      return content;
    });
    expect(subContent).toHaveAttribute("data-slot", "select-sub-content");
    const firstNestedOption = screen.getByRole("option", { name: "Banana" });
    expect(firstNestedOption).not.toHaveClass("data-[highlighted]:bg-muted");
    expect(firstNestedOption).toHaveClass("hover:bg-muted");
    expect(
      document.querySelector('[data-slot="select-content-positioner"]')?.contains(subContent),
    ).toBe(false);
    expect(screen.getByRole("option", { name: "Apple" })).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="select-sub-positioner"]'),
    ).toHaveClass("z-50");

    await user.click(screen.getByRole("option", { name: "Mango" }));

    await waitFor(() => expect(onValueChange).toHaveBeenLastCalledWith("mango", expect.anything()));
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
    expect(trigger).toHaveTextContent("Mango");

    await user.click(trigger);
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "true"));
    expect(trigger).toHaveTextContent("Mango");
  });

  it("keeps nested multi-select options open and renders their check state", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Select multiple onValueChange={onValueChange} items={FRUITS}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectSub>
            <SelectSubTrigger>More fruit</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="banana">Banana</SelectItem>
              <SelectItem value="mango">Mango</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruits" });
    await user.click(trigger);
    const subTrigger = await screen.findByRole("option", { name: "More fruit" });
    const selectedCount = subTrigger.querySelector('[data-slot="select-sub-count"]');
    expect(subTrigger).toHaveAttribute("data-selected-count", "0");
    expect(selectedCount).toHaveTextContent("0");
    expect(selectedCount).toHaveClass("text-muted-foreground/60");
    expect(selectedCount?.nextElementSibling).toBe(subTrigger.querySelector("svg"));
    await user.click(subTrigger);
    const mango = await screen.findByRole("option", { name: "Mango" });
    await user.click(mango);

    await waitFor(() =>
      expect(onValueChange).toHaveBeenLastCalledWith(["mango"], expect.anything()),
    );
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(mango).toHaveAttribute("aria-selected", "true");
    expect(mango.querySelector("[data-slot=select-item-check]")).toHaveAttribute("data-selected");
    expect(subTrigger).toHaveAttribute("data-selected-count", "1");
    expect(selectedCount).toHaveTextContent("1");
  });

  it("supports nested options in the multi-select filter trigger", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Select<string, true>
        multiple
        items={{ active: "Active", archived: "Archived" }}
        defaultValue={["archived"]}
        onValueChange={onValueChange}
      >
        <SelectSortTrigger label="Filter" aria-label="Filter projects" />
        <SelectContent>
          <SelectSub>
            <SelectSubTrigger>More statuses</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectSubContent>
          </SelectSub>
          <SelectItem value="active">Active</SelectItem>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Filter projects" });
    await user.click(trigger);
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "true"));
    const subTrigger = await screen.findByRole("option", { name: "More statuses" });
    await waitFor(() => expect(subTrigger).toHaveAttribute("data-panel-active"));
    expect(subTrigger).toHaveAttribute("data-selected-count", "1");
    await user.click(subTrigger);
    await user.click(await screen.findByRole("option", { name: "Archived" }));

    await waitFor(() =>
      expect(onValueChange).toHaveBeenLastCalledWith([], expect.anything()),
    );
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(subTrigger).toHaveAttribute("data-selected-count", "0");
  });

  it("selects a nested option when a touchpad tap omits pointerdown", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Select items={FRUITS} defaultValue="apple" onValueChange={onValueChange}>
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectSub>
            <SelectSubTrigger>More fruit</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="banana">Banana</SelectItem>
              <SelectItem value="mango">Mango</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "More fruit" }));
    const mango = await screen.findByRole("option", { name: "Mango" });

    fireEvent.mouseDown(mango, { button: 0 });
    fireEvent.mouseUp(mango, { button: 0 });
    fireEvent.click(mango, { button: 0, detail: 1 });

    await waitFor(() => expect(onValueChange).toHaveBeenLastCalledWith("mango", expect.anything()));
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
    expect(trigger).toHaveTextContent("Mango");
  });

  it("opens nested options from the keyboard and returns to the parent row", async () => {
    const user = userEvent.setup();

    render(
      <Select items={FRUITS} defaultValue="apple">
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectSub>
            <SelectSubTrigger>More fruit</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="banana">Banana</SelectItem>
              <SelectItem value="mango">Mango</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    await user.click(trigger);
    await waitFor(() => expect(screen.getByRole("option", { name: "Apple" })).toHaveFocus());
    await user.keyboard("{ArrowDown}{ArrowRight}");

    const subContent = await waitFor(() => {
      const content = document.querySelector<HTMLElement>('[data-slot="select-sub-content"]');
      expect(content).not.toBeNull();
      return content;
    });
    expect(document.activeElement).toBe(
      subContent?.querySelector('[role="option"]:not([aria-disabled="true"])'),
    );

    await user.keyboard("{ArrowLeft}");
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "More fruit" })).toHaveFocus(),
    );
  });

  it("opens a nested panel on its selected option", async () => {
    const user = userEvent.setup();

    render(
      <Select items={FRUITS} defaultValue="mango">
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectSub>
            <SelectSubTrigger>More fruit</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="banana">Banana</SelectItem>
              <SelectItem value="mango">Mango</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    await user.click(await screen.findByRole("option", { name: "More fruit" }));
    await waitFor(() => expect(screen.getByRole("option", { name: "Mango" })).toHaveFocus());
  });

  it("opens a nested panel from pointer hover", async () => {
    const user = userEvent.setup();

    render(
      <Select items={FRUITS}>
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectSub>
            <SelectSubTrigger closeDelay={0}>
              More fruit
            </SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="banana">Banana</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    const subTrigger = await screen.findByRole("option", { name: "More fruit" });
    await user.hover(subTrigger);
    expect(subTrigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("option", { name: "Banana" })).toBeInTheDocument();

    await user.unhover(subTrigger);
    await waitFor(() => expect(subTrigger).toHaveAttribute("aria-expanded", "false"));
  });

  describe("safe triangle", () => {
    // The hover grace period uses timeouts. The popup still opens on a browser animation frame.
    beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true }));
    afterEach(() => vi.useRealTimers());
    const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    // The trigger is left at (95, 50); the panel occupies x 100–200, y 0–100 beside it.
    async function openTowardPanel() {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync });
      render(
        <Select items={FRUITS}>
          <SelectTrigger aria-label="Fruit">
            <SelectValue placeholder="Pick a fruit" />
          </SelectTrigger>
          <SelectContent>
            <SelectSub>
              <SelectSubTrigger>More fruit</SelectSubTrigger>
              <SelectSubContent>
                <SelectItem value="banana">Banana</SelectItem>
              </SelectSubContent>
            </SelectSub>
          </SelectContent>
        </Select>,
      );
      await user.click(screen.getByRole("combobox", { name: "Fruit" }));
      const trigger = await screen.findByRole("option", { name: "More fruit" });
      await user.pointer({ target: trigger, coords: { clientX: 90, clientY: 50 } });
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      const panel = document.querySelector<HTMLElement>('[data-slot="select-sub-content"]')!;
      vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 100, 100));
      await user.pointer({ target: document.body, coords: { clientX: 95, clientY: 50 } });
      return { user, trigger };
    }

    it("keeps the panel open while the pointer crosses rows on its way there", async () => {
      const { user, trigger } = await openTowardPanel();
      // Diagonally up toward the panel, over whatever lies between — longer than the plain
      // close delay, which is what used to drop it.
      await user.pointer({ target: document.body, coords: { clientX: 97, clientY: 35 } });
      await advance(150);
      await user.pointer({ target: document.body, coords: { clientX: 99, clientY: 20 } });
      await advance(150);
      expect(trigger).toHaveAttribute("aria-expanded", "true");
    });

    it("closes as soon as the pointer strays out of the triangle", async () => {
      const { user, trigger } = await openTowardPanel();
      await user.pointer({ target: document.body, coords: { clientX: 60, clientY: 80 } });
      await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
    });

    it("closes once the pointer rests on the way instead of arriving", async () => {
      const { user, trigger } = await openTowardPanel();
      await user.pointer({ target: document.body, coords: { clientX: 97, clientY: 45 } });
      await advance(150);
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      await advance(151);
      expect(trigger).toHaveAttribute("aria-expanded", "false");
    });
  });

  it("doesn't relight a nested panel's parent row when the pointer leaves through the panel", async () => {
    const user = userEvent.setup();
    render(
      <Select items={FRUITS}>
        <SelectTrigger aria-label="Fruit" />
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectSub>
            <SelectSubTrigger>More fruit</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="banana">Banana</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    const parentRow = await screen.findByRole("option", { name: "More fruit" });
    await user.hover(parentRow);
    await waitFor(() => expect(parentRow).toHaveAttribute("aria-expanded", "true"));
    await user.hover(await screen.findByRole("option", { name: "Banana" }));

    await user.hover(screen.getByRole("combobox", { name: "Fruit" }));
    await waitFor(() => expect(parentRow).toHaveAttribute("aria-expanded", "false"));
    // Wherever Base UI puts focus once the nested panel closes — back on its row, or on another —
    // a lit row would be a hover the pointer is no longer making.
    const lit = screen
      .getAllByRole("option", { hidden: true })
      .filter((row) => row.hasAttribute("data-highlighted") || row.hasAttribute("data-panel-active"));
    expect(lit.length).toBeGreaterThan(0);
    for (const row of lit) expect(row).toHaveAttribute("data-panel-dormant");
  });

  it("swaps sibling nested panels with the short animation", async () => {
    const user = userEvent.setup();
    render(
      <Select items={FRUITS}>
        <SelectTrigger aria-label="Fruit" />
        <SelectContent>
          <SelectSub>
            <SelectSubTrigger>Tropical</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="mango">Mango</SelectItem>
            </SelectSubContent>
          </SelectSub>
          <SelectSub>
            <SelectSubTrigger>Orchard</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="apple">Apple</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    await waitFor(() => expect(screen.getByRole("option", { name: "Tropical" })).toHaveFocus());
    await user.keyboard("{ArrowRight}");
    const mango = await screen.findByRole("option", { name: "Mango" });
    // The panel mounts before its animation-frame focus handoff.
    await waitFor(() => expect(mango).toHaveFocus());
    // The first nested panel to open takes the full animation.
    expect(mango.closest('[data-slot="select-sub-content"]')).not.toHaveAttribute("data-swap");

    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(screen.getByRole("option", { name: "Tropical" })).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "Orchard" })).toHaveFocus());
    await user.keyboard("{ArrowRight}");
    const apple = await screen.findByRole("option", { name: "Apple" });
    expect(apple.closest('[data-slot="select-sub-content"]')).toHaveAttribute("data-swap");
  });

  it("commits a nested option from the keyboard like a regular select item", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Select items={FRUITS} defaultValue="apple" onValueChange={onValueChange}>
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectSub>
            <SelectSubTrigger>More fruit</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="banana">Banana</SelectItem>
              <SelectItem value="mango">Mango</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    await user.click(trigger);
    await waitFor(() => expect(screen.getByRole("option", { name: "Apple" })).toHaveFocus());
    await user.keyboard("{ArrowDown}{ArrowRight}");
    await waitFor(() => expect(screen.getByRole("option", { name: "Banana" })).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "Mango" })).toHaveFocus());
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onValueChange).toHaveBeenLastCalledWith("mango", expect.anything()));
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
    expect(trigger).toHaveTextContent("Mango");
  });

  it("opens a select on its selected option, and on its first when there is none", async () => {
    const user = userEvent.setup();

    const { unmount } = render(
      <Select items={FRUITS} defaultValue="banana">
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    // A panel with no field has no separate keyboard: focus is the highlight, so the row the
    // panel marks active is the row that takes it.
    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    await waitFor(() => expect(screen.getByRole("option", { name: "Banana" })).toHaveFocus());
    unmount();

    render(
      <Select items={FRUITS}>
        <SelectTrigger aria-label="Empty fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Empty fruit" }));
    await waitFor(() => expect(screen.getByRole("option", { name: "Apple" })).toHaveFocus());
  });

  it("runs a consumer focus handler without losing the active-row synchronization", async () => {
    const user = userEvent.setup();
    const onFocusCapture = vi.fn();

    render(
      <Select items={FRUITS}>
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana" onFocusCapture={onFocusCapture}>
            Banana
          </SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    const banana = await screen.findByRole("option", { name: "Banana" });
    await waitFor(() => expect(screen.getByRole("option", { name: "Apple" })).toHaveFocus());
    await user.keyboard("{ArrowDown}");

    await waitFor(() => expect(onFocusCapture).toHaveBeenCalled());
    await waitFor(() => expect(banana).toHaveAttribute("data-panel-active"));
  });

  it("uses the same parts for checkbox multi-select without closing the panel", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Select multiple items={FRUITS} defaultValue={["banana"]} onValueChange={onValueChange}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <FruitOptions />
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruits" });
    expect(trigger).toHaveTextContent("1 selected");
    await user.click(trigger);

    expect(await screen.findByRole("listbox")).toHaveAttribute("aria-multiselectable", "true");

    const apple = screen.getByRole("option", { name: "Apple" });
    await user.click(apple);

    await waitFor(() =>
      expect(onValueChange).toHaveBeenLastCalledWith(["banana", "apple"], expect.anything()),
    );
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(apple).toHaveAttribute("aria-selected", "true");
    expect(trigger).toHaveTextContent("2 selected");

    // A trailing check, not a checkbox: the option alone carries the selection.
    const check = apple.querySelector<HTMLElement>("[data-slot=select-item-check]");
    expect(check).toBe(apple.lastElementChild);
    expect(check).toHaveAttribute("data-selected");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("renders an optional icon as an inert leading part", async () => {
    const user = userEvent.setup();

    render(
      <Select
        items={{ apple: "Apple" }}
        defaultValue="apple"
        iconForValue={() => <span data-testid="fruit-icon" />}
      >
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple" icon={<span data-testid="fruit-icon" />}>
            Apple
          </SelectItem>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    expect(trigger.querySelector('[data-testid="fruit-icon"]')).toBeInTheDocument();
    await user.click(trigger);

    const option = await screen.findByRole("option", { name: "Apple" });
    expect(option.querySelector('[data-testid="fruit-icon"]')?.parentElement).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("shows a preselected value's icon from items, before the panel has ever mounted", () => {
    render(
      <Select
        items={[
          { value: "apple", label: "Apple", icon: <span data-testid="apple-icon" /> },
          { value: "banana", label: "Banana", icon: <span data-testid="banana-icon" /> },
        ]}
        defaultValue="apple"
      >
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple" icon={<span data-testid="apple-icon" />}>
            Apple
          </SelectItem>
          <SelectItem value="banana" icon={<span data-testid="banana-icon" />}>
            Banana
          </SelectItem>
        </SelectContent>
      </Select>,
    );

    // No click first: the items register their icons when the popup mounts, so this is
    // the one render where only `items` can answer — and it's every cold load.
    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    expect(trigger).toHaveTextContent("Apple");
    expect(trigger.querySelector('[data-testid="apple-icon"]')).toBeInTheDocument();
    expect(trigger.querySelector('[data-testid="banana-icon"]')).not.toBeInTheDocument();
  });

  it("lets iconForValue win over the items icon", () => {
    render(
      <Select
        items={[{ value: "apple", label: "Apple", icon: <span data-testid="declared" /> }]}
        defaultValue="apple"
        iconForValue={() => <span data-testid="computed" />}
      >
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Fruit" });
    expect(trigger.querySelector('[data-testid="computed"]')).toBeInTheDocument();
    expect(trigger.querySelector('[data-testid="declared"]')).not.toBeInTheDocument();
  });

  it("filters options from an optional plain panel search", async () => {
    const user = userEvent.setup();

    render(
      <Select items={FRUITS} defaultValue="banana">
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent searchable searchPlaceholder="Search fruit">
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
          <SelectItem value="mango">Mango</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    // Awaited: the panel is portalled and mounts through AnimatePresence, so under load the
    // field can land a tick after the click.
    const input = await screen.findByRole("textbox", { name: "Search options" });
    expect(input).toHaveAttribute("placeholder", "Search fruit");
    expect(input).toHaveClass("h-full");
    expect(input).toHaveClass("p-0");
    const strip = input.closest('[data-slot="input-wrapper"]')?.parentElement;
    expect(strip).toHaveClass("h-[38px]", "items-stretch", "px-3.5");
    expect(strip?.querySelector("svg")).not.toBeInTheDocument();

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: "Apple" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: "Banana" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: "Mango" })).toHaveFocus();

    await user.click(input);

    await user.type(input, "man");
    expect(screen.queryByRole("option", { name: "Apple" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Mango" })).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "zzz");
    expect(await screen.findByText("No results.")).toBeInTheDocument();
  });

  it("includes rows from nested panels in the panel search", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Select items={FRUITS} defaultValue="apple" onValueChange={onValueChange}>
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent searchable>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectSub>
            <SelectSubTrigger>More fruit</SelectSubTrigger>
            <SelectSubContent>
              <SelectItem value="banana">Banana</SelectItem>
              <SelectItem value="mango">Mango</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    const input = await screen.findByRole("textbox", { name: "Search options" });
    await user.type(input, "mango");

    const subTrigger = screen.getByRole("option", { name: "More fruit" });
    expect(subTrigger).toHaveAttribute("data-panel-active");
    expect(screen.queryByRole("option", { name: "Apple" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Mango" })).not.toBeInTheDocument();

    await user.click(subTrigger);
    expect(screen.getByRole("option", { name: "Mango" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Banana" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("option", { name: "Mango" }));
    await waitFor(() => expect(onValueChange).toHaveBeenLastCalledWith("mango", expect.anything()));
  });

  it("keeps a closed submenu searchable after its rows unmount and drops removed declarations", async () => {
    const user = userEvent.setup();
    const view = (value: string) => (
      <Select defaultOpen>
        <SelectTrigger aria-label="Fruit" />
        <SelectContent searchable>
          <SelectSub>
            <SelectSubTrigger>More fruit</SelectSubTrigger>
            <SelectSubContent keepMounted={false}>
              <SelectItem value={value}>{value}</SelectItem>
            </SelectSubContent>
          </SelectSub>
        </SelectContent>
      </Select>
    );
    const { rerender } = render(view("Mango"));
    const search = await screen.findByRole("textbox", { name: "Search options" });
    await user.type(search, "mango");
    const trigger = screen.getByRole("option", { name: "More fruit" });
    await user.click(trigger);
    const mango = await screen.findByRole("option", { name: "Mango" });
    await waitFor(() => expect(mango).toHaveFocus());
    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(mango).not.toBeInTheDocument());
    expect(trigger).toBeVisible();

    rerender(view("Pear"));
    expect(await screen.findByText("No results.")).toBeVisible();
    fireEvent.change(search, { target: { value: "pear" } });
    expect(screen.getByRole("option", { name: "More fruit" })).toBeVisible();
  });

  it("opens panel-search selects on their selected rows", async () => {
    const user = userEvent.setup();

    render(
      <>
        <Select items={FRUITS} defaultValue="banana">
          <SelectTrigger aria-label="Single fruit">
            <SelectValue placeholder="Pick a fruit" />
          </SelectTrigger>
          <SelectContent searchable>
            <SelectItem value="apple">Apple</SelectItem>
            <SelectItem value="banana">Banana</SelectItem>
            <SelectItem value="mango">Mango</SelectItem>
          </SelectContent>
        </Select>
        <Select multiple items={FRUITS} defaultValue={["banana", "mango"]}>
          <SelectTrigger aria-label="Multiple fruits">
            <SelectValue placeholder="Pick fruits" />
          </SelectTrigger>
          <SelectContent searchable>
            <SelectItem value="apple">Apple</SelectItem>
            <SelectItem value="banana">Banana</SelectItem>
            <SelectItem value="mango">Mango</SelectItem>
          </SelectContent>
        </Select>
      </>,
    );

    // The field keeps DOM focus while the mark sits on the selection, so Enter confirms the
    // standing choice rather than silently moving it to the top of the list.
    await user.click(screen.getByRole("combobox", { name: "Single fruit" }));
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "Banana" })).toHaveAttribute("data-panel-active"),
    );
    expect(screen.getByRole("option", { name: "Apple" })).not.toHaveAttribute("data-panel-active");

    // Several selections: the most recent one, which is how Base UI's Combobox resolves it in
    // the search variant. All selects open on the same row or none of this is a rule.
    await user.click(screen.getByRole("combobox", { name: "Multiple fruits" }));
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "Mango" })).toHaveAttribute("data-panel-active"),
    );
    expect(screen.getByRole("option", { name: "Banana" })).not.toHaveAttribute(
      "data-panel-active",
    );
  });

  it("holds the active row while a multi-select's checkboxes are toggled", async () => {
    const user = userEvent.setup();

    render(
      <Select multiple items={FRUITS} defaultValue={["banana", "mango"]}>
        <SelectTrigger aria-label="Fruits">
          <SelectValue placeholder="Pick fruits" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
          <SelectItem value="mango">Mango</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruits" }));
    const mango = await screen.findByRole("option", { name: "Mango" });
    await waitFor(() => expect(mango).toHaveAttribute("data-panel-active"));

    // The opening row is decided once, when the panel opens. Toggling a checkbox changes the
    // selection but not where the user is in the list — the panel stays open under a pointer
    // that has not moved, so anything that re-aims the active row yanks it out from under it.
    await user.click(mango);
    expect(mango).toHaveAttribute("data-panel-active");
    expect(screen.getByRole("option", { name: "Banana" })).not.toHaveAttribute(
      "data-panel-active",
    );

    // And the same on the way to an empty selection, which would otherwise fall back to the
    // top row. The active row is the row that was pressed, both times.
    const banana = screen.getByRole("option", { name: "Banana" });
    await user.click(banana);
    expect(banana).toHaveAttribute("data-panel-active");
    expect(screen.getByRole("option", { name: "Apple" })).not.toHaveAttribute(
      "data-panel-active",
    );
  });

  it("runs the highlighted row on Enter, straight from the search field", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Select items={FRUITS} onValueChange={onValueChange}>
        <SelectTrigger aria-label="Fruit">
          <SelectValue placeholder="Pick a fruit" />
        </SelectTrigger>
        <SelectContent searchable searchPlaceholder="Search fruit">
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
          <SelectItem value="mango">Mango</SelectItem>
        </SelectContent>
      </Select>,
    );

    await user.click(screen.getByRole("combobox", { name: "Fruit" }));
    const search = await screen.findByPlaceholderText("Search fruit");
    await waitFor(() => expect(search).toHaveFocus());
    await user.keyboard("man");

    // The caret never leaves the field: no arrow press, so nothing in the list has DOM
    // focus. Enter still has to run whatever the panel is showing as active.
    const active = screen.getByRole("option", { name: "Mango" });
    expect(active).toHaveAttribute("data-panel-active");

    await user.keyboard("{Enter}");
    await waitFor(() => expect(onValueChange).toHaveBeenCalledWith("mango", expect.anything()));
  });
});
