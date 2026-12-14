import { createChangeDetails } from "./change-details";

it("keeps cancellation and propagation local to each change, even for detached callbacks", () => {
  const event = new Event("change");
  const trigger = document.createElement("button");
  const change = { reason: "none", event, trigger, activeThumbIndex: 1 };
  const first = createChangeDetails(change);
  const second = createChangeDetails(change);
  const { cancel, allowPropagation } = first;

  expect(first).toMatchObject(change);
  expect(first.event).toBe(event);
  expect(first.trigger).toBe(trigger);
  cancel();
  expect(first.isCanceled).toBe(true);
  expect(first.isPropagationAllowed).toBe(false);
  allowPropagation();
  expect(first.isPropagationAllowed).toBe(true);
  expect(second.isCanceled).toBe(false);
  expect(second.isPropagationAllowed).toBe(false);
});
