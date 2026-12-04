import { Search, TicketPercent, X } from "lucide-react";
import { useId, useState, type ComponentProps } from "react";
import { ActionButton } from "@/registry/ui/action-button/action-button";
import { Button } from "@/registry/ui/button/button";
import { Alert } from "@/registry/ui/alert/alert";
import { Input, InputCount } from "@/registry/ui/input/input";
import { bool, defineEntry, select, withIcons } from "../schema";
import { INPUT_TYPE_ICONS, STATE_ICONS } from "../setting-icons";

const SIZES = ["sm", "md"] as const;
const VARIANTS = ["default", "plain", "underline"] as const;
const TONES = ["neutral", "accent"] as const;
const TYPES = ["text", "email", "password", "search", "url", "number", "date", "time", "file"] as const;

export const inputEntry = defineEntry({
  slug: "input",
  name: "Input",
  controls: {
    size: select(SIZES, "md"),
    variant: select(VARIANTS, "default"),
    tone: select(TONES, "neutral", "Focus tone"),
    type: withIcons(select(TYPES, "text"), INPUT_TYPE_ICONS),
    multiple: bool(false, "Multiple files", (values) => values.type !== "file"),
    startIcon: bool(false, "Leading icon"),
    endAction: select(["none", "icon", "label"], "none", "Trailing action", (values) => values.type === "number" || values.type === "file"),
    description: bool(false, "Description"),
    count: bool(false, "Character counter", (values) => !["text", "email", "password", "search", "url"].includes(values.type as string)),
    state: withIcons(select(["default", "disabled", "invalid"], "default", "State"), STATE_ICONS),
  },
  render({ size, variant, tone, type, multiple, startIcon, endAction, description, count, state }) {
    const disabled = state === "disabled";
    const invalid = state === "invalid";
    return (
      <div className="w-full max-w-sm">
        <InputPreview
          key={type}
          count={count && ["text", "email", "password", "search", "url"].includes(type)}
          size={size}
          variant={variant}
          tone={tone}
          type={type}
          multiple={type === "file" ? multiple : undefined}
          placeholder="Type something…"
          startIcon={startIcon ? <Search /> : undefined}
          endAction={
            endAction === "icon" ? (
              <Button variant="outline-ghost" size="icon-xs" aria-label="Clear" disabled={disabled}>
                <X />
              </Button>
            ) : endAction === "label" ? (
              <ActionButton
                variant="outline-ghost"
                size="xs"
                icon={<TicketPercent />}
                action={() => new Promise((resolve) => setTimeout(resolve, 900))}
                labels={{ success: "Applied" }}
                disabled={disabled}
              >
                Apply
              </ActionButton>
            ) : undefined
          }
          description={description ? (type === "file" ? "Choose files from your device." : "Enter the value you want to use.") : null}
          disabled={disabled}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={invalid ? "input-error" : undefined}
          aria-label="Input preview"
        />
        {invalid && <Alert id="input-error">Example validation error.</Alert>}
      </div>
    );
  },
});

function InputPreview({ count, ...props }: ComponentProps<typeof Input> & { count: boolean }) {
  const [length, setLength] = useState(0);
  const countId = useId();
  return <>
    <Input {...props} maxLength={count ? 40 : undefined}
      aria-describedby={[props["aria-describedby"], count ? countId : undefined].filter(Boolean).join(" ") || undefined}
      onChange={(event) => setLength(event.currentTarget.value.length)} />
    {count && <div className="mt-1.5 text-end"><InputCount id={countId} length={length} maxLength={40} /></div>}
  </>;
}
