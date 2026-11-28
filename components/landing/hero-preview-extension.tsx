import type { ReactNode } from "react";
import { Archive, Copy, EyeOff, FolderOpen, Link2, Lock, Pencil, Trash2 } from "lucide-react";
import { ContextMenu, ContextMenuTrigger } from "@/registry/ui/context-menu/context-menu";
import { Field, FieldDescription, FieldLabel } from "@/registry/ui/field/field";
import { Input } from "@/registry/ui/input/input";
import { Textarea } from "@/registry/ui/textarea/textarea";
import { itemBase } from "@/registry/ui/dropdown-menu/dropdown-menu.shared";
import { Kbd } from "@/registry/ui/kbd/kbd";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/registry/ui/empty/empty";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/registry/ui/tabs/tabs";
import { Panel } from "./hero-preview-panel";
import { MonthYearPreviewContent } from "./hero-month-year-preview";

type Area = "reading" | "team" | "contextMenu" | "projectForm";
type Preview = { name: string; content: ReactNode; className?: string };

/** Additional vignettes stay inside the artwork's inert boundary. Hoisted content and
 * existing components keep this a still illustration, with no extra effects or timers. */
const previews: Record<Area, Preview[]> = {
  reading: [
    { name: "archive-empty", content: <Empty className="p-2">
      <EmptyHeader><EmptyMedia variant="icon"><Archive /></EmptyMedia><EmptyTitle>Room for something new</EmptyTitle><EmptyDescription>Your archive is clear.</EmptyDescription></EmptyHeader>
    </Empty> },
  ],
  team: [
    { name: "notification-inbox", content: <Tabs defaultValue="unread" variant="pill" appearance="outline" size="sm">
      <TabsList aria-label="Notification filter">
        <TabsTab value="all">All updates</TabsTab>
        <TabsTab value="unread">Unread</TabsTab>
        <TabsTab value="mentions">Mentions</TabsTab>
      </TabsList>
      <TabsPanel value="unread" className="space-y-3 pt-2 text-xs">
        <p>June shared a new exploration</p><p className="text-muted-foreground">Nora resolved your comment</p>
      </TabsPanel>
    </Tabs> },
    { name: "month-year-picker", className: "relative -top-6", content: <MonthYearPreviewContent /> },
  ],
  contextMenu: [
    { name: "context-menu", content: <ContextMenu>
      <ContextMenuTrigger className="flex h-20 items-center justify-center rounded-md border border-dashed border-border text-2xs text-muted-foreground">
        Right click a layer
      </ContextMenuTrigger>
      {/* The menu drawn in place, open at the pointer: the live one opens in a portal. */}
      <div className="-mt-6 ml-10 flex w-52 flex-col rounded-md border border-border material-glass p-1 text-foreground shadow-overlay-drop">
        <div className={itemBase}><Pencil />Rename<Kbd keys="mod+r" className="ml-auto" /></div>
        <div className={`${itemBase} bg-muted`}><Copy />Duplicate<Kbd keys="mod+d" className="ml-auto" /></div>
        <div className={itemBase}><EyeOff />Hide<Kbd keys="mod+shift+h" className="ml-auto" /></div>
        <div className={itemBase}><Lock />Lock</div>
        <div className={itemBase}><Archive />Archive</div>
        <div className="-mx-1 my-1 h-px bg-border" />
        <div className={`${itemBase} text-destructive [&>svg]:text-destructive`}><Trash2 />Delete</div>
      </div>
    </ContextMenu> },
  ],
  projectForm: [
    { name: "field", className: "flex flex-col gap-5", content: <>
      <Field>
        <FieldLabel required>Project name</FieldLabel>
        <Input defaultValue="Website redesign" startIcon={<FolderOpen />} required readOnly tabIndex={-1} />
        <FieldDescription>Visible to everyone in the workspace.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel>Short link</FieldLabel>
        <Input
          placeholder="/p/website"
          startIcon={<Link2 />}
          readOnly
          tabIndex={-1}
        />
      </Field>
      <Field indicator="optional">
        <FieldLabel>Team note</FieldLabel>
        <Textarea defaultValue="Keep the navigation simple." rows={3} autoResize={false} readOnly tabIndex={-1} />
      </Field>
    </> },
  ],
};

export function PreviewExtension({ area, portion }: { area: Area; portion?: "top" | "bottom" }) {
  const topCount = 1;
  const cards = portion === "top" ? previews[area].slice(0, topCount)
    : portion === "bottom" ? previews[area].slice(topCount) : previews[area];
  return cards.map(({ name, content, className }, index) => (
    <Panel key={name} name={name} lift={4 + (index % 4) * 4} className={className}>
      {content}
    </Panel>
  ));
}
