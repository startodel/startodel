// Keep language recognition independent of the JavaScript parser in readers.
const dialects = new Map([
  ["javascript", ""],
  ["js", ""],
  ["cjs", ""],
  ["mjs", ""],
  ["typescript", "ts"],
  ["ts", "ts"],
  ["cts", "ts"],
  ["mts", "ts"],
  ["jsx", "jsx"],
  ["tsx", "ts jsx"],
]);

export function javascriptDialect(language: unknown) {
  return typeof language === "string" ? dialects.get(language.trim().toLowerCase()) : undefined;
}

// A Comparison can hold prose and its language is free-form. Require a known code
// language rather than assuming any label other than "text" means code.
const comparisonCodeLanguages = new Set([
  "asm",
  "assembly",
  "bash",
  "c",
  "c++",
  "cpp",
  "c#",
  "cs",
  "csharp",
  "css",
  "dart",
  "elixir",
  "go",
  "golang",
  "haskell",
  "html",
  "java",
  "json",
  "kotlin",
  "lua",
  "perl",
  "php",
  "py",
  "python",
  "powershell",
  "ps1",
  "r",
  "rb",
  "rs",
  "ruby",
  "rust",
  "scala",
  "sh",
  "shell",
  "sql",
  "swift",
  "vue",
  "xml",
  "yaml",
  "yml",
  "zsh",
]);

export function isCodeLanguage(language: unknown) {
  if (typeof language !== "string") return false;
  const name = language.trim().toLowerCase();
  return javascriptDialect(name) !== undefined || comparisonCodeLanguages.has(name);
}
