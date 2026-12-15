import type { Diagnostic } from "@codemirror/lint";
import ts from "typescript";

const kinds = ts.ScriptElementKind;
const completionTypes = new Map<ts.ScriptElementKind, string>([
  [kinds.functionElement, "function"],
  [kinds.localFunctionElement, "function"],
  [kinds.memberFunctionElement, "method"],
  [kinds.memberVariableElement, "property"],
  [kinds.memberGetAccessorElement, "property"],
  [kinds.memberSetAccessorElement, "property"],
  [kinds.variableElement, "variable"],
  [kinds.letElement, "variable"],
  [kinds.constElement, "variable"],
  [kinds.localVariableElement, "variable"],
  [kinds.parameterElement, "variable"],
  [kinds.classElement, "class"],
  [kinds.interfaceElement, "interface"],
  [kinds.typeElement, "type"],
  [kinds.alias, "type"],
  [kinds.enumElement, "enum"],
  [kinds.moduleElement, "namespace"],
  [kinds.externalModuleName, "namespace"],
  [kinds.keyword, "keyword"],
]);

// Reuse parsed declarations across editors, keeping learner files in separate directories.
const registry = ts.createDocumentRegistry(true, "/");
let nextProject = 0;
const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2025,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  allowImportingTsExtensions: true,
  erasableSyntaxOnly: true,
  noEmit: true,
  allowJs: true,
  checkJs: false,
  strict: false,
  skipLibCheck: true,
  types: ["node"],
};

export function createProject(types: Record<string, string>, files: Record<string, string>) {
  const root = "/work-" + ++nextProject + "/";
  const sources = new Map(
    Object.entries(files).map(([path, code]) => [root + path, code.replace(/\r\n?/g, "\n")]),
  );
  const versions = new Map<string, number>();
  // Node detects ESM syntax in ambiguous .js and .ts files. NodeNext needs
  // a package scope for top-level await and import.meta. Explicit suffixes win.
  if (!sources.has(root + "package.json")) sources.set(root + "package.json", '{"type":"module"}');
  const readFile = (name: string) => sources.get(name) ?? types[name];
  const service = ts.createLanguageService(
    {
      getCompilationSettings: () => options,
      getCurrentDirectory: () => root,
      getDefaultLibFileName: () => "/lib.es2025.d.ts",
      getScriptFileNames: () => [...sources.keys()].filter((name) => /\.[cm]?[jt]s$/.test(name)),
      getScriptVersion: (name) => String(versions.get(name) ?? 0),
      getScriptSnapshot(name) {
        const text = readFile(name);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
      },
      fileExists: (name) => readFile(name) !== undefined,
      readFile,
    },
    registry,
  );

  return {
    dispose: () => service.dispose(),
    update(path: string, text: string) {
      const name = root + path;
      if (sources.get(name) === text) return;
      sources.set(name, text);
      versions.set(name, (versions.get(name) ?? 0) + 1);
    },
    complete(path: string, position: number) {
      return (
        service
          .getCompletionsAtPosition(root + path, position, {})
          ?.entries.map(({ name, kind }) => ({
            label: name,
            type: completionTypes.get(kind) ?? "text",
          })) ?? []
      );
    },
    inspect(path: string, position: number) {
      const name = root + path;
      const info = service.getQuickInfoAtPosition(name, position);
      if (!info) return;
      const target = service
        .getDefinitionAtPosition(name, position)
        ?.find(
          (d) =>
            sources.has(d.fileName) &&
            (d.fileName !== name || d.textSpan.start !== info.textSpan.start),
        );
      return {
        from: info.textSpan.start,
        to: info.textSpan.start + info.textSpan.length,
        signature: ts.displayPartsToString(info.displayParts),
        documentation: ts.displayPartsToString(info.documentation),
        definition: target && {
          path: target.fileName.slice(root.length),
          position: target.textSpan.start,
        },
      };
    },
    diagnostics(path: string): Diagnostic[] {
      const name = root + path;
      return [
        ...service.getSyntacticDiagnostics(name),
        ...service.getSemanticDiagnostics(name),
      ].map((d) => ({
        from: d.start ?? 0,
        to: (d.start ?? 0) + (d.length ?? 0),
        severity: d.category === ts.DiagnosticCategory.Warning ? "warning" : "error",
        message: ts.flattenDiagnosticMessageText(d.messageText, "\n"),
        source: "TS" + d.code,
      }));
    },
  };
}
