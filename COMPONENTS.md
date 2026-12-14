# 4AF Components

## Documentation index

- [Overview](content/docs/index.mdx)
- [Generated component catalog](content/docs/reference/components.mdx)
- [Installation](content/docs/reference/installation.mdx)
- [Design system](content/docs/reference/design.mdx)
- [Engineering contract](content/docs/reference/engineering.mdx)
- [Agent skill](.agents/skills/4af-components/SKILL.md)
- [Component chooser for agents](.agents/skills/4af-components/references/component-catalog.md)

## Sources of truth

Component APIs, examples, and composition guidance belong on the matching page under
[`content/docs/`](content/docs/). The site serves each page as plain Markdown at
`/docs/<component>.md`, including its canonical install and usage examples from
[`lib/component-reference.ts`](lib/component-reference.ts).

[`registry.json`](registry.json) defines the installable catalog;
[`registry/ui/`](registry/ui/) defines the implementation and props. The website catalog and
count are generated from the registry. Demo entries illustrate usage and do not define install
boundaries.

For element replacement, Base UI-backed parts generally accept `render`; standalone parts
use `asChild`. Some parts support both, while wrappers can fix their element. The
[agent catalog](.agents/skills/4af-components/references/component-catalog.md#installable-catalog)
lists the supported swap props for each install. Check the specific part's API before use:
`Button` supports `asChild`, and `Toggle` supports `render`.

Loading components install the shared loader utility and `ClassicLoader` as their default
indicator. See [shared loading indicators](content/docs/reference/engineering.mdx#shared-loading-indicators)
for provider overrides and alternative loaders.
Morph's hidden sizing copies reserve the loader slot without mounting its indicator.
For a known icon or control slot, [Morph's fixed sizing](content/docs/morph.mdx#api)
skips the hidden copies entirely.
Morph, ScrambleText, and AsciiLoader forward native span props and refs to their fixed outer
span. Morph's measured `current` width takes precedence over a caller's `style.width`.
[Morph's `effect="characters"`](content/docs/morph.mdx#api) morphs text letter by letter
(`"blur"` adds a staggered rise into focus) and falls back to the whole-item swap for JSX.
Only the two letter effects load the text engine. Button uses the shared `morphVariants`
poses for loading feedback and installs without Morph. Components with changing labels expose the effect as
`labelEffect`; Action Button and Copy Button default to `"characters"`, the rest to `"swap"`.
The [shared foundation](content/docs/reference/engineering.mdx#shared-foundation) lists the helpers
that install transitively, including `change-details` for Select, Slider, and Scrub Slider.
Alert Dialog, Sidebar, Matrix Loader, and Number Animation install `use-media-query` for
responsive layouts, display density, and motion preferences.

For keyboard hints, use [Kbd and KbdGroup](content/docs/kbd.mdx#api), with platform-aware key labels, sequences, shared sizing, and context-aware colors. Command Palette, Dropdown Menu shortcuts, and Sidebar share it; Command Palette preserves its existing re-export.

For rolling numeric readouts, see [Number Animation](content/docs/number-animation.mdx#api), shared by Badge counts, Slider values, and Progress values.

For removable tags, animated counts, dots, and interactive labels, see [Badge](content/docs/badge.mdx#api).
Badge text uses Morph’s measured `current` sizing for smooth width changes, including custom button and link roots.
The built-in dot and a direct `BadgeDot` both center on the first line of a wrapping label.
For inline messages with titles, descriptions, and controlled dismissal, see [Alert](content/docs/alert.mdx#api).

For custom application frames, see [Sidebar Layout's header slots](content/docs/sidebar-layout.mdx#api).
`SidebarHeaderRow` sizes its buttons from their content and shares leftover width equally; use `flex-none` to keep a button at its content width.
For page-like `SidebarMenuCollapsibleTrigger` rows, pass `isActive` and select the page in `onClick`: inactive pages open their section, while active pages toggle it. Omit `isActive` for disclosure-only rows.
Page-like rows have a separate chevron button that toggles the section without selecting the page.
For shared hints across several triggers, cursor tracking, and separately composed popup parts,
see [Tooltip's shared and composable APIs](content/docs/tooltip.mdx#shared-tooltips).
For smoothly resizing anchored panels, shared triggers, and custom portal composition, see [Popover](content/docs/popover.mdx#api). Tall panels use Scroll Area automatically.
For shared link previews, stable placement, loading placeholders, and scrolling content, see [Hover Card](content/docs/hover-card.mdx#api). Hover Card and Popover install the shared `use-popup-height` utility for smooth sizing.
For photos that open full screen, zooming out of their place on the page, with captions and several photos in one frame (`photos`), see [Lightbox](content/docs/lightbox.mdx#api).
For shared row-action menus, wrapping labels, custom popup containers, and state-based row styling, see [Dropdown Menu](content/docs/dropdown-menu.mdx#api).
For right-click and long-press menus at the pointer, with touch hold feedback and the same rows, see [Context Menu](content/docs/context-menu.mdx#api).
For an application menu bar whose menus reuse every Dropdown Menu row, with a sliding open-menu highlight and instant switching, see [Menubar](content/docs/menubar.mdx#api).
For notification counts, status dots, and actions that replace badges on hover, see
[Sidebar's badge and action composition](content/docs/sidebar.mdx#menu-badges-and-actions).
Sidebar also closes mobile navigation after ordinary links and supports configurable, scoped shortcuts.
For actions over selected text, [Selection Toolbar](content/docs/selection-toolbar.mdx#api) wraps controls at its viewport width cap. Use a flex wrapper to keep a separator with the following action.
For document heading navigation, see [Table of Contents](content/docs/table-of-contents.mdx#api) and [Table of Contents Lines](content/docs/table-of-contents-lines.mdx#api). Both follow the document's text direction, and line-based rows grow to fit wrapped titles.
For externally controlled feedback, errors held by hover or keyboard focus, and manual action resets, see [Action Button](content/docs/action-button.mdx#api).
For the same feedback controls around a persistent on/off state, see [Action Toggle](content/docs/action-toggle.mdx#api).
For independent icon/background fills, custom rendering, and state-aware styling, see [Toggle](content/docs/toggle.mdx#api).
For drag gestures, optimistic saves, and shared loading indicators in an on/off control, see [Switch](content/docs/switch.mdx#saving).
For shared checkbox values, select-all parents, and nested selections, see [Checkbox groups](content/docs/checkbox.mdx#groups-and-select-all).
For custom radio rendering, state-based classes, and validation styling, see [Radio](content/docs/radio.mdx#api).
For grouped options, state-based classes, Field errors, stable icon registration (change the icon key when its appearance changes), and popup containers, see [Select](content/docs/select.mdx#api), [Select Search](content/docs/select-search.mdx#api), and [Select Aligned](content/docs/select-aligned.mdx#api).
For automatic native validation styling and character counts, see [Input](content/docs/input.mdx#validation).
For auto-growing multiline input, row limits, form wiring, and submit shortcuts, see [Textarea](content/docs/textarea.mdx#api).
For progress bars, stacked segments, or rings with a value readout, see [Progress composition](content/docs/progress.mdx#api).
For search, filters, pagination, column visibility, automatic sorting, and row selection, see [Data Table](content/docs/data-table.mdx#data-driven-tables). Its optional data model uses TanStack Table; hand-composed rows remain supported.
For pinned columns with automatic spacing and fades, wrapping text, row headings, and aligned numeric cells, see [Table](content/docs/table.mdx#api); Data Table shares these features.
For grouped headers, Table accepts `columnLayouts` for loading and empty rows; data-driven tables derive these from visible leaf columns automatically. Server pagination supports `rowCount` totals and `pageCount: -1` when the count is unknown.
For dividers with rich labels, alignment, and decorative mode, see [Separator](content/docs/separator.mdx#api).
For edge panels that adapt to viewport height and support custom surfaces, see [Sheet](content/docs/sheet.mdx#api).
For fixed dialog headers and footers around a scrolling body, shared trigger payloads, and nested layers,
see [Dialog](content/docs/dialog.mdx#api). Its portal, backdrop, and popup can also be composed separately.
[Alert Dialog](content/docs/alert-dialog.mdx#shared-dialog-parts) reuses those same parts and installs Dialog as a dependency; it adds async confirmation actions, Cancel focus, optional media, keyboard action navigation, and configurable outside dismissal.
For content-sized placeholders and text loading lines, see [Skeleton](content/docs/skeleton.mdx#api).
For compact empty states, staggered entrances, semantic headings, and rich descriptions, see [Empty](content/docs/empty.mdx#api).
For color-aware text highlights with one-time playback, active and responsive controls, see [Text Shimmer](content/docs/text-shimmer.mdx#api).
For labels that mark required or optional controls, with descriptions and errors tied to any control, see [Field](content/docs/field.mdx#api).
For vertical controls, draggable ranges, and formatted numeric values, see [Slider](content/docs/slider.mdx#api).
For design-tool values such as sizes and angles, scrubbed along a ruler with edge scrolling, typed after a click, or nudged by chevrons, see [Scrub Slider](content/docs/scrub-slider.mdx#api).
For single dates, multiple separate dates, or a continuous range, see [Date Picker](content/docs/date-picker.mdx#api).
For custom breadcrumb elements, separator styles, sibling-page menus, and middle crumbs collapsed into a menu or an animated expansion with focus transfer, see [Breadcrumb](content/docs/breadcrumb.mdx#api).
For disclosures with custom icons, state-based styling, and gap-aware collapsing, see [Collapsible](content/docs/collapsible.mdx#api).
For horizontal or vertical tabs, automatic overflow scrolling, icons, and custom panels, see [Tabs](content/docs/tabs.mdx#api).
For an animated halftone background behind hero or card content, with built-in palettes, one color, or a theme-token ramp and a CSS fallback, see [Halftone Horizon](content/docs/halftone-horizon.mdx#api). For the same arched glow written in monospace characters, see [ASCII Horizon](content/docs/ascii-horizon.mdx#api); built from square tiles, see [Pixel Horizon](content/docs/pixel-horizon.mdx#api).

When API or behavior changes, update its owning component page and canonical usage reference.
Keep this file as an index and the agent chooser focused on selecting components; link to the
owning page instead of adding another copy of its API guidance.
