import { Copy } from "lucide-react";
import { CopyButton } from "@/registry/ui/copy-button/copy-button";
import { CONTROL_VARIANTS, LABEL_EFFECTS, TEXT_SIZES } from "../button-options";
import { bool, defineEntry, select } from "../schema";

const VALUE = "npx shadcn@latest add https://4af.selfsimilar.dev/r/copy-button.json";

export const copyButtonEntry = defineEntry({
  slug: "copy-button",
  name: "Copy Button",
  controls: {
    variant: select(CONTROL_VARIANTS, "outline-ghost"),
    size: select(TEXT_SIZES, "md"),
    shape: select(["rectangular", "pill"], "rectangular", "Shape"),
    // `merge` is the default copy icon, whose squares merge into the check; `morph` passes a
    // plain copy icon, so success runs it through Morph to the drawn check like any custom icon.
    icon: select(["merge", "morph"], "merge", "Icon effect"),
    withLabel: bool(false, "Show a label"),
    greenOnSuccess: bool(true, "Green on success"),
    lazy: bool(false, "Async value"),
    labelEffect: select(LABEL_EFFECTS, "characters", "Label effect", (values) => !values.withLabel),
  },
  render({ variant, size, shape, icon, withLabel, greenOnSuccess, lazy, labelEffect }) {
    return (
      <CopyButton
        key={withLabel ? "labelled" : "icon"}
        // The function form defers the work to the press. Here it also waits, to show the
        // pending state a real fetch would produce. A plain string can show the same
        // pending state if the clipboard write itself takes longer than pendingDelay.
        value={
          lazy
            ? async () => {
                await new Promise((resolve) => setTimeout(resolve, 900));
                return VALUE;
              }
            : VALUE
        }
        variant={variant}
        size={size}
        shape={shape}
        greenOnSuccess={greenOnSuccess}
        icon={icon === "morph" ? <Copy /> : undefined}
        labelEffect={labelEffect}
      >
        {withLabel ? "Copy command" : undefined}
      </CopyButton>
    );
  },
});
