import { OctagonAlert } from "lucide-react";
import { Alert } from "@/registry/ui/alert/alert";
import { Field } from "@base-ui/react/field";
import { useId, useState, type ComponentProps } from "react";
import { InputCount } from "@/registry/ui/input/input";
import { Button } from "@/registry/ui/button/button";
import { Textarea } from "@/registry/ui/textarea/textarea";
import { bool, defineEntry, range, select, withIcons } from "../schema";
import { STATE_ICONS } from "../setting-icons";

const TONES = ["neutral", "accent"] as const;

export const textareaEntry = defineEntry({
  slug: "textarea",
  name: "Textarea",
  controls: {
    variant: select(["default", "plain"] as const, "default", "Variant"),
    tone: select(TONES, "neutral", "Focus tone"),
    // Grow follows the content between the row bounds; resizable adds a drag grip instead.
    height: select(["grow", "resizable", "fixed"], "grow", "Height"),
    // A fixed or resizable field opens at the lower bound; only growing reaches the upper.
    rows: range([3, 10], { min: 1, max: 24, label: "Rows" }),
    submitOnShortcut: bool(false, "Submit shortcut"),
    count: bool(false, "Character counter"),
    description: bool(false, "Description"),
    state: withIcons(select(["default", "disabled", "invalid"], "default", "State"), STATE_ICONS),
  },
  render({ variant, tone, height, rows, submitOnShortcut, count, description, state }) {
    const [minRows, maxRows] = rows;
    const disabled = state === "disabled";
    const invalid = state === "invalid";
    return (
      <div className="w-full max-w-sm">
        <TextareaPreview
          variant={variant}
          tone={tone}
          placeholder="Type something…"
          resizable={height === "resizable"}
          autoResize={height === "grow"}
          minRows={minRows}
          maxRows={maxRows}
          submitOnShortcut={submitOnShortcut}
          description={description ? "Include any details that would be helpful." : null}
          disabled={disabled}
          invalid={invalid}
          count={count}
        />
      </div>
    );
  },
});

/** A soft limit: the field accepts more and reports how far over it is. */
const COUNT_LIMIT = 150;
/** The count turns amber this many characters before the limit. */
const COUNT_WARNING = 15;

function TextareaPreview({ invalid, count, ...props }: ComponentProps<typeof Textarea> & { invalid: boolean; count: boolean }) {
  const [submitted, setSubmitted] = useState(false);
  const [length, setLength] = useState(0);
  const countId = useId();
  return <form className="space-y-3" onSubmit={(event) => {
    event.preventDefault();
    event.currentTarget.reset();
    setLength(0);
    setSubmitted(true);
  }}>
    <Field.Root name="notes" invalid={invalid || (count && length > COUNT_LIMIT) || undefined}>
      <Field.Label className="sr-only">Textarea preview</Field.Label>
      <Textarea {...props} required={props.submitOnShortcut}
        aria-describedby={count ? countId : undefined}
        onChange={(event) => {
          setSubmitted(false);
          setLength(event.currentTarget.value.length);
        }} />
      {count && <div className="mt-1.5 flex items-start justify-between gap-3">
        {length > COUNT_LIMIT ? (
          <Field.Error match className="flex items-center gap-1.5 text-xs text-destructive">
            <OctagonAlert className="size-3.5 shrink-0" aria-hidden />
            {length - COUNT_LIMIT} character{length - COUNT_LIMIT === 1 ? "" : "s"} over the limit
          </Field.Error>
        ) : <span />}
        <InputCount id={countId} length={length} maxLength={COUNT_LIMIT} threshold={COUNT_WARNING} />
      </div>}
      {invalid && <Field.Error match render={<Alert />}>Example validation error.</Field.Error>}
    </Field.Root>
    {props.submitOnShortcut && <div className="flex items-center justify-between gap-3">
      <span role="status" className="text-xs text-muted-foreground">{submitted ? "Submitted" : "Ctrl / ⌘ + Enter to submit"}</span>
      <Button variant="outline-ghost" type="submit" size="sm" disabled={props.disabled}>Submit</Button>
    </div>}
  </form>;
}
