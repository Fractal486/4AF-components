import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ComponentProps } from "react";
import { ComponentCatalog, ComponentCount } from "@/components/component-catalog";
import { ComponentField } from "@/components/site/component-field";
import { ComponentReference } from "@/components/component-reference";
import { Dim, Swatch } from "@/components/site/color-swatch";
import { DesignFigure } from "@/components/site/design-figures";
import { DocsCodePre } from "@/components/docs-code-block";
import { DocsHeading } from "@/components/docs-heading";
import { InlineLink } from "@/components/inline-link";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/registry/ui/table/table";

function DocsTable(props: ComponentProps<"table">) {
  return (
    <Table
      {...props}
      wrap
      outline
      verticalLines
      stickyHeader={false}
      wrapperClassName="not-prose my-6"
    />
  );
}

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    a: InlineLink,
    h1: (props: ComponentProps<"h1">) => <DocsHeading as="h1" {...props} />,
    h2: (props: ComponentProps<"h2">) => <DocsHeading as="h2" {...props} />,
    h3: (props: ComponentProps<"h3">) => <DocsHeading as="h3" {...props} />,
    h4: (props: ComponentProps<"h4">) => <DocsHeading as="h4" {...props} />,
    h5: (props: ComponentProps<"h5">) => <DocsHeading as="h5" {...props} />,
    h6: (props: ComponentProps<"h6">) => <DocsHeading as="h6" {...props} />,
    pre: DocsCodePre,
    table: DocsTable,
    thead: TableHeader,
    tbody: TableBody,
    tfoot: TableFooter,
    tr: TableRow,
    th: TableHead,
    td: TableCell,
    caption: TableCaption,
    ComponentCatalog,
    ComponentCount,
    ComponentField,
    ComponentReference,
    DesignFigure,
    Dim,
    Swatch,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
