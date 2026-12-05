type Drawing = typeof import("../../content/anatomy/data-table.json");

export function mount(root: HTMLElement, model: Drawing["model"]): () => void;
