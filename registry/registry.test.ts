import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";
import { SITE_URL } from "../lib/site";
import tsconfig from "../tsconfig.json";

interface RegistryItem {
  name: string;
  type: string;
  docs?: string;
  dependencies?: string[];
  registryDependencies?: string[];
  files?: { path: string; target?: string }[];
}

const registry = JSON.parse(readFileSync(resolve("registry.json"), "utf8")) as {
  items: RegistryItem[];
};
const items = new Map(registry.items.map((item) => [item.name, item]));
// Next, Vitest, and these checks share tsconfig's paths. TypeScript cannot repeat a
// wildcard in a target (`<name>/<name>.variants.ts`), so those aliases stay explicit there.
const { options: compilerOptions } = ts.convertCompilerOptionsFromJson(
  tsconfig.compilerOptions,
  process.cwd(),
);
const moduleResolutionCache = ts.createModuleResolutionCache(process.cwd(), (path) => path, compilerOptions);

function resolveSource(specifier: string, importer: string) {
  if (!specifier.startsWith("@/") && !specifier.startsWith(".")) return null;
  // Stylesheets are shipped assets, not TypeScript modules. Resolve their actual paths
  // so the same existence and dependency-closure checks apply to them.
  if (specifier.endsWith(".css")) {
    const path = specifier.startsWith("@/")
      ? resolve(specifier.slice(2))
      : resolve(dirname(importer), specifier);
    return existsSync(path) ? relative(process.cwd(), path).replaceAll("\\", "/") : null;
  }
  const { resolvedModule } = ts.resolveModuleName(
    specifier, resolve(importer), compilerOptions, ts.sys, moduleResolutionCache,
  );
  return resolvedModule
    ? relative(process.cwd(), resolvedModule.resolvedFileName).replaceAll("\\", "/")
    : null;
}

const isClientModule = (source: ts.SourceFile) => {
  const first = source.statements[0];
  return (
    first != null &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use client"
  );
};

// React hooks that the server build doesn't provide. A module calling one already runs only
// on the client, under an importer's "use client", whether or not it says so itself.
const CLIENT_ONLY_REACT = new Set([
  "useActionState",
  "useContext",
  "useDeferredValue",
  "useEffect",
  "useEffectEvent",
  "useEvent",
  "useImperativeHandle",
  "useInsertionEffect",
  "useLayoutEffect",
  "useOptimistic",
  "useReducer",
  "useRef",
  "useState",
  "useSyncExternalStore",
  "useTransition",
]);

const usesClientOnlyReact = (source: ts.SourceFile) =>
  source.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === "react" &&
      statement.importClause?.namedBindings != null &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some((element) =>
        CLIENT_ONLY_REACT.has((element.propertyName ?? element.name).text),
      ),
  );

interface BuiltFile {
  path: string;
  target: string;
  type: string;
  content: string;
}

function checkInstalledImports(consumer: string, files: BuiltFile[], cli: string) {
  mkdirSync(consumer);
  writeFileSync(resolve(consumer, "package.json"), JSON.stringify({ name: "registry-test", private: true }));
  const aliases = { components: "@/components", ui: "@/components/ui", lib: "@/lib", utils: "@/lib/utils", hooks: "@/hooks" };
  const paths = { "@/*": ["./*"] };
  writeFileSync(resolve(consumer, "tsconfig.json"), JSON.stringify({ compilerOptions: { paths } }));
  writeFileSync(resolve(consumer, "components.json"), JSON.stringify({
    style: "new-york", rsc: true, tsx: true, aliases,
    tailwind: { config: "", css: "globals.css", baseColor: "neutral", cssVariables: true },
  }));
  writeFileSync(resolve(consumer, "globals.css"), '@import "tailwindcss";\n');
  writeFileSync(resolve(consumer, "THIRD_PARTY_NOTICES.md"), "Consumer notices\n");
  // Install the built file payloads together so the CLI can resolve their targets offline.
  // Registry dependency declarations are verified independently for each item below.
  const fixture = "./registry-fixture.json";
  writeFileSync(resolve(consumer, fixture), JSON.stringify({ name: "registry-fixture", type: "registry:block", files }));
  execFileSync(process.execPath, [cli, "add", fixture, "--yes"], { cwd: consumer, stdio: "pipe", timeout: 30_000 });
  expect(readFileSync(resolve(consumer, "licenses/4af/THIRD_PARTY_NOTICES.md"))).toEqual(
    readFileSync(resolve("THIRD_PARTY_NOTICES.md")),
  );
  expect(readFileSync(resolve(consumer, "THIRD_PARTY_NOTICES.md"), "utf8")).toBe("Consumer notices\n");

  const options = { ...compilerOptions, baseUrl: consumer, paths };
  const unresolved: string[] = [];
  for (const file of files) {
    const installed = resolve(consumer, file.target.replace(/^@ui\//, "components/ui/").replace(/^@lib\//, "lib/"));
    const content = readFileSync(installed, "utf8");
    if (!/\.tsx?$/.test(installed)) continue;
    const source = ts.createSourceFile(installed, content, ts.ScriptTarget.Latest);
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      const specifier = statement.moduleSpecifier;
      if (!specifier || !ts.isStringLiteral(specifier)) continue;
      const name = specifier.text;
      if (!name.startsWith("@/") && !name.startsWith(".")) continue;
      if (name.endsWith(".css") && existsSync(resolve(dirname(installed), name))) continue;
      if (!ts.resolveModuleName(name, installed, options, ts.sys).resolvedModule) {
        unresolved.push(`${file.target}: ${name}`);
      }
    }
  }
  expect(unresolved).toEqual([]);
}

describe("registry", () => {
  it("builds LF-only payloads whose imports and re-exports resolve after shadcn installs them", () => {
    // Build fresh payloads so this also works before public/r exists, without reading
    // stale output or overwriting a dev server's registry during the test.
    const output = mkdtempSync(resolve(tmpdir(), "4af-registry-lf-"));
    try {
      const cli = createRequire(import.meta.url).resolve("shadcn");
      execFileSync(process.execPath, [cli, "build", "--output", output], {
        stdio: "pipe",
        timeout: 30_000,
      });
      const files = new Map<string, BuiltFile>();
      for (const item of registry.items) {
        const built = JSON.parse(readFileSync(resolve(output, `${item.name}.json`), "utf8")) as {
          files?: BuiltFile[];
        };
        for (const file of built.files ?? []) {
          expect(file.content, `${item.name}: ${file.path}`).toBeTypeOf("string");
          expect(file.content, `${item.name}: ${file.path}`).not.toContain("\r");
          files.set(file.target, file);
        }
      }
      checkInstalledImports(resolve(output, "consumer"), [...files.values()], cli);
    } finally {
      rmSync(output, { recursive: true, force: true });
    }
  }, 65_000);

  it("links every component to its docs page, which shadcn prints after installing it", () => {
    for (const item of registry.items.filter((entry) => entry.type === "registry:ui")) {
      expect(item.docs, item.name).toBe(
        `Docs: ${SITE_URL}/docs/${item.name} (Markdown: ${SITE_URL}/docs/${item.name}.md)`,
      );
    }
  });

  it("references existing source files", () => {
    for (const item of registry.items) {
      for (const file of item.files ?? []) expect(existsSync(resolve(file.path))).toBe(true);
    }
  });

  it("names dependencies by their public registry URL instead of built-in shadcn names", () => {
    for (const item of registry.items) {
      for (const dependency of item.registryDependencies ?? []) {
        expect(dependency.startsWith(`${SITE_URL}/r/`)).toBe(true);
        expect(dependency).toMatch(/\/r\/[a-z0-9-]+\.json$/);
        const name = dependency.split("/").at(-1)?.replace(/\.json$/, "");
        expect(name && items.has(name)).toBe(true);
      }
    }
  });

  it("declares the complete source and package dependency closure", () => {
    const dependencyName = (url: string) => url.split("/").at(-1)?.replace(/\.json$/, "");
    const closureFor = (root: RegistryItem) => {
      const closure = new Set<string>();
      const visit = (item: RegistryItem) => {
        if (closure.has(item.name)) return;
        closure.add(item.name);
        for (const url of item.registryDependencies ?? []) {
          const name = dependencyName(url);
          const dependency = name ? items.get(name) : undefined;
          if (dependency) visit(dependency);
        }
      };
      visit(root);
      return closure;
    };
    // Button shares the swap poses with Morph but must not install its letter engine.
    expect(closureFor(items.get("button")!)).not.toContain("morph");

    const packageName = (specifier: string) =>
      specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0]!;
    const missing: string[] = [];
    for (const item of registry.items) {
      const closure = closureFor(item);
      const availableFiles = new Set(
        [...closure].flatMap((name) => items.get(name)?.files?.map((file) => file.path) ?? []),
      );
      const availablePackages = new Set(
        [...closure].flatMap((name) => items.get(name)?.dependencies ?? []),
      );

      for (const file of item.files ?? []) {
        if (!/\.tsx?$/.test(file.path)) continue;
        const source = ts.createSourceFile(
          file.path,
          readFileSync(resolve(file.path), "utf8"),
          ts.ScriptTarget.Latest,
          true,
        );
        for (const statement of source.statements) {
          if (
            !(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) ||
            !statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)
          ) {
            continue;
          }
          const specifier = statement.moduleSpecifier.text;
          if (/^@base-ui\/react\/internals\//.test(specifier)) {
            expect(file.path).toBe("registry/ui/alert-dialog/alert-dialog.footer.tsx");
            expect(specifier).toMatch(/\/composite$/);
            expect(item.dependencies).toContain("@base-ui/react");
          }
          const sourcePath = resolveSource(specifier, file.path);
          if (sourcePath) {
            if (!availableFiles.has(sourcePath)) {
              missing.push(`${item.name}: ${file.path} imports undeclared ${sourcePath}`);
            }
            continue;
          }
          if (specifier.startsWith(".") || specifier.startsWith("@/")) {
            missing.push(`${item.name}: ${file.path} cannot resolve ${specifier}`);
          } else {
            const dependency = packageName(specifier);
            if (
              dependency !== "react" &&
              dependency !== "react-dom" &&
              !availablePackages.has(dependency)
            ) {
              missing.push(`${item.name}: ${file.path} imports undeclared package ${dependency}`);
            }
          }
        }
      }
    }

    expect(missing).toEqual([]);
  });

  it("declares only packages and library utilities imported by the item's own files", () => {
    const unused: string[] = [];
    for (const item of registry.items) {
      const importedFiles = new Set<string>();
      const importedPackages = new Set<string>();
      for (const file of item.files ?? []) {
        if (!/\.tsx?$/.test(file.path)) continue;
        const source = ts.createSourceFile(file.path, readFileSync(resolve(file.path), "utf8"), ts.ScriptTarget.Latest, true);
        for (const statement of source.statements) {
          if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement))) continue;
          const specifier = statement.moduleSpecifier;
          if (!specifier || !ts.isStringLiteral(specifier)) continue;
          const sourcePath = resolveSource(specifier.text, file.path);
          if (sourcePath) importedFiles.add(sourcePath);
          else if (!specifier.text.startsWith(".") && !specifier.text.startsWith("@/")) {
            importedPackages.add(specifier.text.startsWith("@")
              ? specifier.text.split("/").slice(0, 2).join("/")
              : specifier.text.split("/")[0]!);
          }
        }
      }
      for (const dependency of item.dependencies ?? []) {
        if (!importedPackages.has(dependency)) unused.push(`${item.name}: unused package ${dependency}`);
      }
      for (const url of item.registryDependencies ?? []) {
        const name = url.split("/").at(-1)!.replace(/\.json$/, "");
        const dependency = items.get(name)!;
        // Theme/CSS dependencies need no import. Components may also supply composition APIs.
        if (dependency.type !== "registry:lib") continue;
        if (!dependency.files?.some((file) => importedFiles.has(file.path))) {
          unused.push(`${item.name}: unused library ${name}`);
        }
      }
    }
    expect(unused).toEqual([]);
  });

  // A Server Component sees a "use client" module's exports as client references: it can
  // render a component from there, but calling a hook or function from there throws. So a
  // module that could render on the server may only take components (PascalCase) from one.
  it("keeps server-compatible modules from calling client-only exports", () => {
    const paths = new Set(registry.items.flatMap((item) => item.files?.map((file) => file.path) ?? []));
    const parse = (path: string) =>
      ts.createSourceFile(path, readFileSync(resolve(path), "utf8"), ts.ScriptTarget.Latest, true);

    const violations: string[] = [];
    for (const path of paths) {
      if (!/\.tsx?$/.test(path) || /\.test\.tsx?$/.test(path)) continue;
      const source = parse(path);
      if (isClientModule(source) || usesClientOnlyReact(source)) continue;

      for (const statement of source.statements) {
        if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
          continue;
        }
        const clause = statement.importClause;
        if (!clause || clause.isTypeOnly) continue;
        const target = resolveSource(statement.moduleSpecifier.text, path);
        if (!target || !isClientModule(parse(target))) continue;

        const bindings = clause.namedBindings;
        const names = [
          ...(clause.name ? [clause.name.text] : []),
          ...(bindings && ts.isNamedImports(bindings)
            ? bindings.elements.filter((element) => !element.isTypeOnly).map((element) => element.name.text)
            : []),
          ...(bindings && ts.isNamespaceImport(bindings) ? [`* as ${bindings.name.text}`] : []),
        ];
        for (const name of names) {
          if (!/^[A-Z]/.test(name)) violations.push(`${path} imports ${name} from client-only ${target}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("does not install Motion for the CSS-only table of contents", () => {
    expect(items.get("table-of-contents")?.dependencies ?? []).not.toContain("motion");
    expect(items.get("table-of-contents")?.registryDependencies ?? []).not.toContain(
      `${SITE_URL}/r/motion.json`,
    );
  });

  it("ships the design foundation and direct Button dependencies", () => {
    expect(items.get("button")?.registryDependencies).toEqual(
      expect.arrayContaining([
        `${SITE_URL}/r/4af-theme.json`,
        `${SITE_URL}/r/cn.json`,
        `${SITE_URL}/r/motion.json`,
      ]),
    );
  });

  it("ships every direct Dropdown Menu component dependency", () => {
    expect(items.get("dropdown-menu")?.registryDependencies).toEqual(
      expect.arrayContaining([`${SITE_URL}/r/input.json`]),
    );
  });

  it("ships every direct Command Palette component dependency", () => {
    expect(items.get("command-palette")?.registryDependencies).toEqual(
      expect.arrayContaining([
        `${SITE_URL}/r/morph.json`,
        `${SITE_URL}/r/use-action.json`,
      ]),
    );
  });

  it("installs the Textarea's shared Input variants at the flat UI alias", () => {
    expect(items.get("textarea")?.files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "registry/ui/input/input.variants.ts",
          target: "@ui/input.variants.ts",
        }),
      ]),
    );
    expect(readFileSync(resolve("registry/ui/textarea/textarea.tsx"), "utf8")).toContain(
      'from "@/registry/ui/ui/input.variants"',
    );
  });

  it("installs shared Button variants at the flat UI alias", () => {
    expect(items.get("button")?.files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "registry/ui/button/button.variants.ts",
          target: "@ui/button.variants.ts",
        }),
      ]),
    );
    expect(readFileSync(resolve("registry/ui/delete-button/delete-button.tsx"), "utf8")).toContain(
      'from "@/registry/ui/ui/button.variants"',
    );
    expect(readFileSync(resolve("registry/ui/toggle/toggle.tsx"), "utf8")).toContain(
      'from "@/registry/ui/ui/button.variants"',
    );
  });

  it("installs Alert Dialog's shared Dialog imports and re-exports at the flat UI alias", () => {
    expect(items.get("dialog")?.files).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: "registry/ui/dialog/dialog.shared.tsx", target: "@ui/dialog.shared.tsx" }),
    ]));
    const sharedImports: string[] = [];
    for (const file of items.get("alert-dialog")?.files ?? []) {
      const source = ts.createSourceFile(file.path, readFileSync(resolve(file.path), "utf8"), ts.ScriptTarget.Latest, true);
      for (const statement of source.statements) {
        if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement))) continue;
        const specifier = statement.moduleSpecifier;
        if (!specifier || !ts.isStringLiteral(specifier) || !specifier.text.endsWith("/dialog.shared")) continue;
        sharedImports.push(specifier.text);
        expect(specifier.text, file.path).toBe("@/registry/ui/ui/dialog.shared");
        expect(resolveSource(specifier.text, file.path)).toBe("registry/ui/dialog/dialog.shared.tsx");
      }
    }
    expect(sharedImports.length).toBeGreaterThan(0);
  });

  it("ships the custom tokens consumed by installable components", () => {
    const theme = items.get("4af-theme") as {
      cssVars?: {
        theme?: Record<string, string>;
        light?: Record<string, string>;
        dark?: Record<string, string>;
      };
      css?: Record<string, unknown>;
    };

    expect(theme.cssVars?.theme).toEqual(
      expect.objectContaining({
        "color-success": "var(--success)",
        "radius-xs": "3px",
        "radius-sm": "5px",
        "text-2xs": "0.6875rem",
        "shadow-overlay-drop": "var(--elevation-overlay-drop)",
        "animate-matrix-pulse": "matrix-pulse var(--matrix-cycle, 1.2s) var(--ease-in-out) infinite",
      }),
    );
    expect(theme.cssVars?.light).toEqual(
      expect.objectContaining({
        destructive: "oklch(0.654 0.232 28.7)",
        success: "oklch(0.52 0.13 152)",
        "elevation-overlay-drop": "0 8px 16px -6px oklch(0 0 0 / 0.1), 0 16px 32px -8px oklch(0 0 0 / 0.12)",
      }),
    );
    expect(theme.cssVars?.dark).toEqual(
      expect.objectContaining({
        background: "oklch(0.100 0 0)",
        "elevation-overlay-drop": "0 16px 32px -12px oklch(0 0 0 / 0.7)",
      }),
    );
    expect(theme.css).toHaveProperty("@keyframes text-shimmer");
    expect(theme.css).toHaveProperty("@keyframes matrix-pulse");
  });
});
