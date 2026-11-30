import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CopyLine } from "./copy-line";

it("keeps the command visible and allows an immediate retry after a failed copy", async () => {
  const user = userEvent.setup();
  const write = vi.spyOn(navigator.clipboard, "writeText")
    .mockRejectedValueOnce(new Error("Permission denied"))
    .mockResolvedValueOnce(undefined);
  render(<CopyLine value="install command" />);
  const button = screen.getByRole("button", { name: "Copy: install command" });

  await user.click(button);
  expect(button).toHaveAttribute("data-status", "error");
  expect(button).toHaveTextContent("install command");
  expect(screen.getByRole("status")).toHaveTextContent("Couldn't copy");
  await user.click(button);
  expect(write).toHaveBeenCalledTimes(2);
  expect(write).toHaveBeenCalledWith("install command");
  expect(button).toHaveAttribute("data-status", "success");
  expect(screen.getByRole("status")).toHaveTextContent("Copied!");
  expect(button).toHaveTextContent("install command");
});
