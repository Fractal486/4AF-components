"use client";

import { Select as BaseSelect } from "@base-ui/react/select";
import { createChangeDetails } from "@/registry/lib/change-details";
import { useCallback, useMemo, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { SelectContext, SelectActiveItemContext, SelectSearchContext } from "./select.context";
import type { SelectSize } from "./select.shared";
import { getRegisteredItem, isEquivalentNode, selectItemEquality, stillEdge } from "./select.utils";

// Keep the installable component's public API at this entry point.
export { SelectContent, type SelectFooterAction } from "./select.content";
export { useSelectSearch } from "./select.context";
export {
  SelectItem,
  SelectGroup,
  SelectGroupLabel,
  SelectSeparator,
  type SelectItemProps,
  type SelectSeparatorProps,
} from "./select.item";
export type { SelectSize } from "./select.shared";
export {
  SelectSub,
  SelectSubContent,
  SelectSubTrigger,
  type SelectSubContentProps,
  type SelectSubProps,
  type SelectSubTriggerProps,
} from "./select.sub";
export {
  SelectSortTrigger,
  SelectTrigger,
  SelectValue,
  type SelectSortTriggerProps,
  type SelectTriggerProps,
} from "./select.trigger";

/**
 * A single or multi-select with Base UI keyboard navigation, typeahead, focus management,
 * positioning, form input, and ARIA. The panel scales and blurs in, then fades on close.
 *
 * `multiple` keeps the panel open and switches values and items to count/checkbox forms.
 */

interface SelectOptionInfo {
  text: string;
  parentValue: unknown;
  disabled: boolean;
}

interface SelectOptionRegistration extends SelectOptionInfo {
  node: HTMLElement | null;
  count: number;
}

type DisplayItem = { value: unknown; label?: ReactNode; icon?: ReactNode };

export interface SelectProps<Value, Multiple extends boolean | undefined = false>
  extends Omit<ComponentProps<typeof BaseSelect.Root<Value, Multiple>>, "children" | "items"> {
  /**
   * Base UI's item mapping, widened by one optional field: an `icon` alongside each
   * `label`. Declaring both here is what lets a preselected value show its icon on the
   * first paint, before the popup has mounted and the items have registered themselves.
   *
   * ```tsx
   * items={[{ value: "sans", label: "Sans-serif", icon: <Type /> }]}
   * ```
   *
   * Every shape Base UI accepts still works; the icon is only available on the array
   * form, since the record form is `{ value: label }` and has nowhere to put one.
   */
  items?:
    | ReadonlyArray<{ label: ReactNode; value: Value; icon?: ReactNode }>
    | ComponentProps<typeof BaseSelect.Root<Value, Multiple>>["items"];
  /**
   * Resolves the icon shown in the closed single-select value — for icons that are
   * computed rather than declared. Prefer `items` when the set is a fixed list: it's
   * one declaration per option, and it resolves before mount either way.
   */
  iconForValue?: (value: Value) => ReactNode | undefined;
  /** Compact 24px (`xs`), 30px (`sm`, default), or 34px (`md`) form-row size. */
  size?: SelectSize;
  children: ReactNode;
}

export function Select<Value, Multiple extends boolean | undefined = false>({
  open,
  defaultOpen,
  onOpenChange,
  value,
  defaultValue,
  onValueChange,
  children,
  multiple,
  isItemEqualToValue,
  iconForValue,
  size = "sm",
  ...props
}: SelectProps<Value, Multiple>) {
  const equals = useMemo(() => selectItemEquality(isItemEqualToValue), [isItemEqualToValue]);
  const displayItems = useMemo<readonly DisplayItem[]>(() => {
    if (!Array.isArray(props.items)) return [];
    if (Array.isArray(props.items[0]?.items)) return props.items.flatMap((group) => group.items);
    return props.items;
  }, [props.items]);
  const [uncontrolled, setUncontrolled] = useState(defaultOpen ?? false);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : uncontrolled;
  const [searchQuery, setSearchQuery] = useState("");
  const [triggerSizing, setTriggerSizing] = useState<"field" | "content">("field");
  const [triggerNode, setTriggerNode] = useState<HTMLElement | null>(null);
  const [panelEdge, setPanelEdge] = useState<"start" | "end">("start");
  const nestedPanelNodesRef = useRef<Set<HTMLElement>>(new Set());
  const registerNestedPanel = useCallback((node: HTMLElement | null) => {
    if (node) {
      nestedPanelNodesRef.current.add(node);
    } else {
      for (const panel of nestedPanelNodesRef.current) {
        if (!panel.isConnected) nestedPanelNodesRef.current.delete(panel);
      }
    }
  }, []);
  const isNestedPanelTarget = useCallback((target: EventTarget | null) => {
    if (!(target instanceof Node)) return false;
    for (const panel of nestedPanelNodesRef.current) {
      if (panel.contains(target)) return true;
    }
    return false;
  }, []);

  // Mirror the selection so a trigger can read it for its own display and styling — a
  // filter chip that shows its picks and dashes its border while nothing is chosen. Base
  // UI stays the source of truth via `value`/`onValueChange`; this just tracks a copy.
  const isValueControlled = value !== undefined;
  // `null` (not `undefined`) for an empty single-select, so Base UI stays controlled from
  // the first render rather than flipping controlled↔uncontrolled when a value lands.
  const [uncontrolledValue, setUncontrolledValue] = useState<Value | Value[] | null>(
    () => (defaultValue ?? (multiple ? ([] as Value[]) : null)) as Value | Value[] | null,
  );
  const currentValue = isValueControlled ? value : uncontrolledValue;
  const values = useMemo<unknown[]>(
    () =>
      multiple
        ? Array.isArray(currentValue)
          ? currentValue
          : []
        : currentValue == null
          ? []
          : [currentValue],
    [currentValue, multiple],
  );
  const handleValueChange = useCallback<
    NonNullable<SelectProps<Value, Multiple>["onValueChange"]>
  >(
    (next, details) => {
      onValueChange?.(next, details);
      if (!isValueControlled && !details.isCanceled) setUncontrolledValue(next as Value | Value[]);
    },
    [isValueControlled, onValueChange],
  );

  const [labels, setLabels] = useState<Map<unknown, ReactNode>>(() => new Map());
  const registerLabel = useCallback((v: unknown, label: ReactNode) => {
    setLabels((current) => {
      if (label == null) {
        if (!current.has(v)) return current;
        const next = new Map(current);
        next.delete(v);
        return next;
      }

      if (current.has(v) && isEquivalentNode(current.get(v), label)) return current;
      return new Map(current).set(v, label);
    });
  }, []);
  const unregisterLabel = useCallback((v: unknown) => {
    setLabels((current) => {
      if (!current.has(v)) return current;
      const next = new Map(current);
      next.delete(v);
      return next;
    });
  }, []);
  // A registered label (from a mounted `SelectItem`) wins; otherwise fall back to the
  // `items` mapping, so a preselected value shows its label before the panel is ever opened.
  const labelFor = useCallback(
    (v: unknown) => {
      const registered = getRegisteredItem(labels, v, equals);
      if (registered != null) return registered;
      if (Array.isArray(props.items)) return displayItems.find((item) => equals(item.value, v))?.label;
      if (props.items && v != null && Object.hasOwn(props.items, String(v))) {
        return (props.items as Record<string, ReactNode>)[String(v)];
      }
    },
    [displayItems, equals, labels, props.items],
  );
  const firstItem = useMemo(() => labels.keys().next().value, [labels]);

  // Top-level items register the text a panel search matches against. Nested item text has its
  // own registry because closed Base UI portals register their rows after the outer panel opens.
  const [optionTexts, setOptionTexts] = useState<Map<unknown, SelectOptionRegistration>>(
    () => new Map(),
  );
  const [nestedOptionTexts, setNestedOptionTexts] = useState<
    Map<unknown, SelectOptionRegistration>
  >(() => new Map());
  const registerOptionText = useCallback(
    (v: unknown, text: string, parentValue?: unknown, disabled = false, node: HTMLElement | null = null) => {
      if (parentValue !== undefined) {
        setNestedOptionTexts((current) => {
          const previous = current.get(v);
          return new Map(current).set(v, {
            text,
            parentValue,
            disabled,
            node,
            count: (previous?.count ?? 0) + 1,
          });
        });
        return;
      }

      setOptionTexts((current) => {
        const previous = current.get(v);
        return new Map(current).set(v, {
          text,
          parentValue,
          disabled,
          node,
          count: (previous?.count ?? 0) + 1,
        });
      });
    },
    [],
  );
  const unregisterOptionText = useCallback((v: unknown) => {
    setNestedOptionTexts((current) => {
      const previous = current.get(v);
      if (!previous) return current;
      const next = new Map(current);
      if (previous.count > 1) {
        next.set(v, { ...previous, count: previous.count - 1 });
      } else {
        next.delete(v);
      }
      return next;
    });

    setOptionTexts((current) => {
      const previous = current.get(v);
      if (!previous) return current;
      const next = new Map(current);
      if (previous.count > 1) {
        next.set(v, { ...previous, count: previous.count - 1 });
      } else {
        next.delete(v);
      }
      return next;
    });
  }, []);
  const matchesQuery = useCallback(
    (text: string) => {
      const q = searchQuery.trim().toLocaleLowerCase();
      return q === "" || text.toLocaleLowerCase().includes(q);
    },
    [searchQuery],
  );
  const hasMatchingDescendant = useCallback(
    (parentValue: unknown) => {
      if (searchQuery.trim() === "" || nestedOptionTexts.size === 0) return false;

      const visited = new Set<unknown>();
      const findMatch = (ancestor: unknown): boolean => {
        const allOptions: [unknown, SelectOptionInfo][] = [
          ...optionTexts,
          ...nestedOptionTexts,
        ];
        for (const [value, option] of allOptions) {
          if (!Object.is(option.parentValue, ancestor) || visited.has(value)) continue;
          visited.add(value);
          if (matchesQuery(option.text) || findMatch(value)) return true;
        }
        return false;
      };

      return findMatch(parentValue);
    },
    [matchesQuery, nestedOptionTexts, optionTexts, searchQuery],
  );
  // Emptiness depends on text, even before a lazily mounted row has a DOM node.
  const hasVisibleItems = useMemo(() => [...optionTexts].some(([value, option]) =>
    option.parentValue === undefined && (matchesQuery(option.text) || hasMatchingDescendant(value)),
  ), [hasMatchingDescendant, matchesQuery, optionTexts]);

  // The row a panel opens on. A select opens on its own answer: the current selection, which
  // is also the row the eye is already looking for. Only once a query narrows the list does
  // the top match take over — by then the selection may not even be in the list, and what
  // was typed is the better guess at what Enter should take.
  //
  // Read from the end, so a multi-select opens on the *most recent* choice. That's the one
  // point where several rows could claim it, and it's settled this way because Base UI's own
  // Combobox settles it this way — its `selectedIndex` is the last entry of the value array,
  // and the search variant inherits that. Matching it here is what keeps all selects
  // opening on the same row; the alternative would be reordering the array handed to the
  // primitive, which would change what `onValueChange` reports.
  //
  // Guarded on the item being registered, so a value with no option in the list (stale, or
  // supplied before the rows mount) falls through to the top row instead of arming nothing.
  // The selection as it stood when the panel opened, not as it stands now. A multi-select
  // stays open while its checkboxes are toggled, and reading the live selection here would
  // re-aim the active row on every toggle: unchecking the row under the pointer would send
  // the highlight to whatever the selection fell back to — another chosen row, or the top of
  // the list — while the pointer hasn't moved at all. Where the panel opens is a question
  // asked once, on the way in.
  const [openingValues, setOpeningValues] = useState<unknown[]>(values);

  const getOpeningItem = useCallback((list: HTMLElement | null) => {
    if (!list) return undefined;
    const byNode = new Map([...optionTexts].map(([value, option]) => [option.node, { value, ...option }]));
    const candidates = Array.from(list.querySelectorAll<HTMLElement>('[role="option"]'))
      .map((node) => byNode.get(node))
      .filter((option) => option && !option.disabled &&
        (matchesQuery(option.text) || hasMatchingDescendant(option.value)));
    if (searchQuery.trim() === "") {
      for (let index = openingValues.length - 1; index >= 0; index -= 1) {
        const chosen = candidates.find((option) => option && equals(option.value, openingValues[index]));
        if (chosen) return chosen.value;
      }
    }
    return candidates[0]?.value;
  }, [equals, hasMatchingDescendant, matchesQuery, openingValues, optionTexts, searchQuery]);
  const [activeItem, setActiveItem] = useState<unknown>(undefined);
  const [panelSearch, setPanelSearch] = useState(false);

  /**
   * Everything that resets when the panel opens or closes, adjusted during render rather
   * than in an effect.
   *
   * Nothing here synchronises with anything outside React — it's state derived from a
   * transition — so an effect would only schedule a second render after the first had
   * already painted the stale value. React's own answer to that is to compare against the
   * previous value during render: the reset lands in the same pass that flips `isOpen`,
   * and the discarded first pass never commits.
   *
   * The search query resets on *open*, not on close. Clearing as the panel closes
   * un-hides every option while the exit animation is still running, so a filtered panel
   * visibly grows back to full height on its way out. Holding the query until the next
   * open means the panel fades out exactly as it looked, and the stale query is invisible
   * in between. The active item is the reverse: it's meaningless once the list is gone.
   */
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setSearchQuery("");
      setOpeningValues(values);
    } else {
      setActiveItem(undefined);
    }
  }

  const clear = useCallback((event?: MouseEvent<HTMLButtonElement>) => {
    const empty = (multiple ? ([] as Value[]) : null) as Value | Value[] | null;
    // Select has no clear-press reason. Use its programmatic-change reason, retaining the
    // originating click and the same cancellation contract as ordinary option changes.
    const details = createChangeDetails({
      reason: "none", event: event?.nativeEvent ?? new Event("base-ui"), trigger: event?.currentTarget,
    });
    handleValueChange(empty as never, details);
  }, [handleValueChange, multiple]);

  const [icons, setIcons] = useState<Map<unknown, ReactNode>>(() => new Map());
  const registerIcon = useCallback((value: unknown, icon: ReactNode | undefined) => {
    setIcons((current) => {
      if (icon == null) {
        if (!current.has(value)) return current;
        const next = new Map(current);
        next.delete(value);
        return next;
      }

      if (current.has(value) && isEquivalentNode(current.get(value), icon)) return current;
      return new Map(current).set(value, icon);
    });
  }, []);
  const unregisterIcon = useCallback((value: unknown) => {
    setIcons((current) => {
      if (!current.has(value)) return current;
      const next = new Map(current);
      next.delete(value);
      return next;
    });
  }, []);
  // A registered icon (from a mounted `SelectItem`) wins; then a computed one; then the
  // `items` mapping — the only one of the three that can answer before the panel has
  // ever been opened.
  const iconFor = useCallback(
    (value: unknown) =>
      getRegisteredItem(icons, value, equals) ??
      (value == null
        ? undefined
        : (iconForValue?.(value as Value) ?? displayItems.find((item) => equals(item.value, value))?.icon)),
    [displayItems, equals, iconForValue, icons],
  );

  const handleOpenChange = useCallback<
    NonNullable<SelectProps<Value, Multiple>["onOpenChange"]>
  >(
    (next, details) => {
      if (!next && details.reason === "outside-press" && isNestedPanelTarget(details.event.target)) {
        // A nested panel is portaled outside the main popup to escape its clipping boundary,
        // but it still belongs to this select. Let the nested root handle the child press.
        details.cancel();
      }
      onOpenChange?.(next, details);
      if (details.isCanceled) return;
      // Measured as it opens and held until it closes, so the panel stays put while a
      // multi-select's trigger grows and shrinks with each pick.
      if (next && triggerNode) setPanelEdge(stillEdge(triggerNode));
      if (!isControlled) setUncontrolled(next);
    },
    [isControlled, isNestedPanelTarget, onOpenChange, triggerNode],
  );
  const setOpen = useCallback(
    (nextOpen: boolean, details?: unknown) => {
      // A programmatic close — a footer action, say — has no Base UI event behind it, and
      // `handleOpenChange` reads `reason` and `isCanceled` off the details either way.
      // Standing one in here keeps the context setter callable without one.
      handleOpenChange(
        nextOpen,
        (details ?? { reason: undefined, isCanceled: false, cancel: () => undefined }) as never,
      );
    },
    [handleOpenChange],
  );
  const setValue = useCallback(
    (nextValue: unknown, details?: unknown) => {
      handleValueChange(nextValue as never, details as never);
    },
    [handleValueChange],
  );

  const context = useMemo(() => ({
    open: isOpen,
    multiple: Boolean(multiple),
    disabled: Boolean(props.disabled),
    readOnly: Boolean(props.readOnly),
    setOpen,
    setValue,
    registerNestedPanel,
    isNestedPanelTarget,
    size,
    triggerSizing,
    setTriggerSizing,
    setTriggerNode,
    panelEdge,
    values,
    equals,
    registerIcon,
    unregisterIcon,
    iconFor,
    registerLabel,
    unregisterLabel,
    labelFor,
    firstItem,
    registerOptionText,
    unregisterOptionText,
    setActiveItem,
    panelSearch,
    setPanelSearch,
    clear,
  }), [isOpen, multiple, props.disabled, props.readOnly, setOpen, setValue,
    registerNestedPanel, isNestedPanelTarget, size, triggerSizing, panelEdge, values, equals,
    registerIcon, unregisterIcon, iconFor, registerLabel, unregisterLabel, labelFor,
    firstItem, registerOptionText, unregisterOptionText, panelSearch, clear]);
  const searchContext = useMemo(() => ({
    matchesQuery,
    hasVisibleItems,
    hasMatchingDescendant,
    getOpeningItem,
    searchQuery,
    setSearchQuery,
  }), [matchesQuery, hasVisibleItems, hasMatchingDescendant, getOpeningItem, searchQuery]);

  return (
    <SelectContext.Provider value={context}>
      <SelectSearchContext.Provider value={searchContext}>
        <SelectActiveItemContext.Provider value={activeItem}>
          <BaseSelect.Root
            open={isOpen}
            onOpenChange={handleOpenChange}
            defaultOpen={defaultOpen}
            multiple={multiple}
            isItemEqualToValue={isItemEqualToValue ? equals : undefined}
            value={currentValue as never}
            onValueChange={handleValueChange as never}
            {...props}
          >
            {children}
          </BaseSelect.Root>
        </SelectActiveItemContext.Provider>
      </SelectSearchContext.Provider>
    </SelectContext.Provider>
  );
}
