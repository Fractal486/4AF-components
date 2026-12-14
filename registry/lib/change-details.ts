/** Give custom edits the same cancellation and propagation controls as Base UI changes. */
export function createChangeDetails<const T extends { reason: string; event: Event; trigger: Element | undefined }>(
  change: T,
) {
  let canceled = false;
  let propagationAllowed = false;
  return {
    ...change,
    cancel() { canceled = true; },
    allowPropagation() { propagationAllowed = true; },
    get isCanceled() { return canceled; },
    get isPropagationAllowed() { return propagationAllowed; },
  };
}
