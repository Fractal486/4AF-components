import { render, waitFor } from "@testing-library/react";
import { mockWebAnimations } from "../../../test/web-animations";
import { Morph } from "./morph";

// The plugins also import the animation code. An eager plugin import defeats the split
// even when the React binding itself is lazy.
const loadPlugins = vi.hoisted(() => vi.fn());
vi.mock("./morph.text-diff", async (importOriginal) => {
  loadPlugins();
  return importOriginal();
});

it("loads letter effects only for animatable text and keeps the latest label visible", async () => {
  const items = { idle: "Copy\nlink", done: "Copied" };
  const { container, rerender, unmount } = render(<Morph activeKey="idle" items={items} />);
  rerender(<Morph activeKey="idle" items={items} effect="characters" />);
  expect(loadPlugins).not.toHaveBeenCalled(); // No Web Animations API in jsdom.

  const animations = mockWebAnimations();
  try {
    rerender(<Morph activeKey="idle" items={items} />);
    const mixed = { ...items, done: <strong>Copied</strong> };
    rerender(<Morph activeKey="idle" items={mixed} effect="blur" />);
    expect(loadPlugins).not.toHaveBeenCalled();

    const label = () => container.querySelector('[data-slot="morph"] > :not([aria-hidden])');
    rerender(<Morph activeKey="idle" items={items} effect="characters" />);
    expect(label()).toHaveTextContent("Copy");
    expect(label()?.innerHTML).toBe("Copy<br>link");
    expect(label()).toHaveClass("[grid-area:1/1]");
    rerender(<Morph activeKey="done" items={items} effect="blur" />);
    expect(label()).toHaveTextContent("Copied");
    await waitFor(() => expect(label()).toHaveAttribute("data-morph-root"));
    expect(label()).toHaveTextContent("Copied");
    expect(loadPlugins).toHaveBeenCalledOnce();
  } finally {
    unmount();
    animations.restore();
  }
});
