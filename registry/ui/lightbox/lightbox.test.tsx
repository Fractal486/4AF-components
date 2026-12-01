import { createRef } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { Lightbox } from "./lightbox";

const PHOTO = { src: "/photo.webp", alt: "A harbour at dusk", width: 1600, height: 1000 };

describe("Lightbox", () => {
  it("opens full screen when the photo is pressed and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<Lightbox {...PHOTO} />);

    const trigger = screen.getByRole("button", { name: "Open A harbour at dusk full screen" });
    expect(trigger).toHaveAttribute("data-slot", "lightbox");
    await user.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "A harbour at dusk" });
    expect(dialog).toHaveAttribute("data-slot", "lightbox-popup");
    expect(screen.getByRole("img", { name: "A harbour at dusk" })).toHaveAttribute("src", "/photo.webp");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("zooms the full-screen photo on a press and back out on the next", async () => {
    const user = userEvent.setup();
    render(<Lightbox {...PHOTO} defaultOpen />);

    const zoom = await screen.findByRole("button", { name: "Zoom in" });
    const image = screen.getByRole("img", { name: "A harbour at dusk" });
    await user.click(zoom);
    expect(zoom).toHaveAttribute("data-zoomed");
    expect(zoom).toHaveAccessibleName("Zoom out");
    expect(Number(image.style.scale)).toBeGreaterThanOrEqual(2);

    await user.click(zoom);
    expect(zoom).not.toHaveAttribute("data-zoomed");
    expect(image.style.scale).toBe("1");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes from its Close button", async () => {
    const user = userEvent.setup();
    render(<Lightbox {...PHOTO} defaultOpen />);

    await user.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("supports controlled state", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const { rerender } = render(<Lightbox {...PHOTO} open={false} onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole("button", { name: /full screen/ }));
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.anything());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(<Lightbox {...PHOTO} open onOpenChange={onOpenChange} />);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("fits the full-screen photo to the viewport from the given size", async () => {
    render(<Lightbox {...PHOTO} defaultOpen />);

    const image = await screen.findByRole("img", { name: "A harbour at dusk" });
    expect(image.style.aspectRatio).toBe("1600 / 1000");
    expect(image.style.width).toContain("1600px");
  });

  it("forwards its ref, classes, and other props to the photo's button", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Lightbox {...PHOTO} ref={ref} className="w-80" data-testid="photo" />);

    const trigger = screen.getByTestId("photo");
    expect(ref.current).toBe(trigger);
    expect(trigger).toHaveClass("w-80");
    expect(trigger.querySelector('[data-slot="lightbox-image"]')).toHaveAttribute("width", "1600");
  });

  it("shows a caption full screen as the view's description", async () => {
    render(<Lightbox {...PHOTO} caption="Taken from the harbour wall" defaultOpen />);

    const dialog = await screen.findByRole("dialog");
    expect(screen.getByText("Taken from the harbour wall")).toHaveAttribute("data-slot", "lightbox-caption");
    expect(dialog).toHaveAccessibleDescription("Taken from the harbour wall");
  });
});

describe("Lightbox with multiple photos", () => {
  const PHOTOS = [
    { src: "/a.webp", alt: "First", width: 800, height: 600 },
    { src: "/b.webp", alt: "Second", width: 600, height: 800, caption: "Second caption" },
    { src: "/c.webp", alt: "Third", width: 800, height: 600 },
  ];

  it("shows one photo at a time on the page and steps between them", async () => {
    const user = userEvent.setup();
    const onIndexChange = vi.fn();
    render(<Lightbox photos={PHOTOS} onIndexChange={onIndexChange} />);

    expect(screen.getByRole("group", { name: "3 photos" })).toHaveAttribute("data-slot", "lightbox");
    const first = screen.getByRole("button", { name: "Open First full screen, photo 1 of 3" });
    expect(first).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("button", { name: /Second full screen/ })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("button", { name: "Previous photo" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next photo" }));
    expect(onIndexChange).toHaveBeenLastCalledWith(1);
    expect(screen.getByRole("button", { name: /Second full screen/ })).toHaveAttribute("tabindex", "0");
  });

  it("opens full screen on the photo showing and keeps the page in step with the view", async () => {
    const user = userEvent.setup();
    render(<Lightbox photos={PHOTOS} defaultIndex={1} />);

    await user.click(screen.getByRole("button", { name: /Second full screen/ }));
    expect(await screen.findByRole("dialog", { name: "Second" })).toBeInTheDocument();
    expect(screen.getByText("Photo 2 of 3")).toBeInTheDocument();
    expect(screen.getByText("Second caption")).toBeInTheDocument();

    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Next photo" }));
    expect(screen.getByRole("dialog", { name: "Third" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Next photo" })).toBeDisabled();

    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(screen.getByRole("dialog", { name: "First" })).toBeInTheDocument();
    // The page sits behind the modal view, hidden from the accessibility tree while it is open.
    expect(screen.getByRole("button", { name: /First full screen/, hidden: true })).toHaveAttribute("tabindex", "0");
  });

  it("wraps around when it loops", async () => {
    const user = userEvent.setup();
    render(<Lightbox photos={PHOTOS} loop />);

    await user.click(screen.getByRole("button", { name: "Previous photo" }));
    expect(screen.getByRole("button", { name: /Third full screen/ })).toHaveAttribute("tabindex", "0");
  });

  it("follows a controlled index", () => {
    const { rerender } = render(<Lightbox photos={PHOTOS} index={0} />);
    rerender(<Lightbox photos={PHOTOS} index={2} />);
    expect(screen.getByRole("button", { name: /Third full screen/ })).toHaveAttribute("tabindex", "0");
  });

  it("shows no dots or arrows for a lone photo", async () => {
    render(<Lightbox {...PHOTO} defaultOpen />);

    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: "Next photo" })).not.toBeInTheDocument();
  });
});
