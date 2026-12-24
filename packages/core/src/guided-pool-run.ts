import { ReadableBlock } from "./content.ts";
import { lessonMarkdownParser } from "./lesson-terms.ts";
import { exampleParser } from "./quiz-terms.ts";

const markdown = lessonMarkdownParser();

// Recognise a specific comparison, not arbitrary concurrent JavaScript. A
// different valid experiment can still receive the ordinary Run advisory.
function comparisonSwitch(code: string, language: unknown) {
  const tree = exampleParser(language)?.parse(code);
  if (!tree) return;
  const root = tree.topNode;
  type Node = typeof root;
  const text = (node: { from: number; to: number }) => code.slice(node.from, node.to);
  function children(node: Node) {
    const result: Node[] = [];
    for (let part = node.firstChild; part; part = part.nextSibling)
      if (!["(", ")", "{", "}", ",", "LineComment", "BlockComment"].includes(part.name))
        result.push(part);
    return result;
  }
  const cursor = tree.cursor();
  do {
    // Keep process control (including exit and in-script environment
    // changes) and suspension outside this small supported shape.
    if (
      cursor.type.isError ||
      cursor.name === "AwaitExpression" ||
      (cursor.name === "VariableName" && text(cursor) === "process")
    )
      return;
  } while (cursor.next());

  const imports = new Map<string, string>();
  for (const declaration of root.getChildren("ImportDeclaration")) {
    const source = declaration.getChild("String");
    const group = declaration.getChild("ImportGroup");
    if (!group || !source || declaration.getChild("type")) return;
    for (const name of children(group)) {
      if (name.name !== "VariableDefinition") return;
      imports.set(text(name), text(source).slice(1, -1));
    }
  }

  const callbacks = new Set<string>();
  const loggers = new Set(["console.log"]);
  function call(statement: Node) {
    return statement.name === "ExpressionStatement" &&
      statement.firstChild?.name === "CallExpression"
      ? statement.firstChild
      : undefined;
  }
  for (const fn of root.getChildren("FunctionDeclaration")) {
    const name = fn.getChild("VariableDefinition");
    const body = fn.getChild("Block");
    if (!name || !body) continue;
    callbacks.add(text(name));
    const lines = children(body);
    const callee = lines.length === 1 && call(lines[0]!)?.firstChild;
    if (callee && text(callee) === "console.log") loggers.add(text(name));
  }

  function job(statement: Node, module: string) {
    const expression = call(statement);
    const name = expression?.firstChild;
    const list = expression?.getChild("ArgList");
    if (name?.name !== "VariableName" || !list || imports.get(text(name)) !== module) return false;
    const args = children(list);
    const callback = args.pop();
    if (
      !callback ||
      !(
        ["ArrowFunction", "FunctionExpression"].includes(callback.name) ||
        callbacks.has(text(callback)) ||
        text(callback) === "console.log"
      )
    )
      return false;
    const input = args.map((arg) => arg.name).join(",");
    switch (text(name)) {
      case "readFile":
        return module === "node:fs" && (input === "String" || input === "String,String");
      case "pbkdf2":
        return module === "node:crypto" && input === "String,String,Number,Number,String";
      case "scrypt":
        return module === "node:crypto" && input === "String,String,Number";
      default:
        return false;
    }
  }

  // Only simple logging can separate the guarded submission from readFile.
  // Do not count calls in callbacks, branches with exits or arbitrary setup.
  function logging(statement: Node) {
    const expression = call(statement);
    const args = expression?.getChild("ArgList");
    return (
      expression?.firstChild &&
      loggers.has(text(expression.firstChild)) &&
      args &&
      children(args).every((a) => a.name === "String")
    );
  }
  const statements = children(root).filter((s) => !logging(s));
  const read = statements.pop();
  const guard = statements.pop();
  if (!read || !job(read, "node:fs") || guard?.name !== "IfStatement" || guard.getChild("else"))
    return;
  const condition = guard.getChild("ParenthesizedExpression");
  const body = guard.getChild("Block");
  if (!condition || !body) return;
  const [flag, extra] = children(condition);
  if (flag?.name !== "VariableName" || extra) return;
  const jobs = children(body).filter((s) => !logging(s));
  if (jobs.length !== 1 || !job(jobs[0]!, "node:crypto")) return;

  let initial = false;
  for (const line of statements) {
    if (line.name === "ImportDeclaration" || line.name === "FunctionDeclaration") continue;
    if (line.name === "VariableDeclaration" && line.firstChild?.name === "const") {
      const declaration = /^const\s+([\w$]+)\s*=\s*false\s*;?$/.exec(text(line));
      if (declaration?.[1] === text(flag)) initial = true;
      continue;
    }
    const callee = call(line)?.firstChild;
    if (!callee || text(callee) !== "setTimeout") return;
  }
  if (initial) return text(flag);
}

export function poolInstructions(source: string, entry: string, flag: string) {
  const tokens = markdown.parse(source, {});
  const prose = tokens.flatMap((t) => (t.type === "inline" && t.children ? [t.children] : []));
  const mentions = prose.some(
    (parts) =>
      parts.some((t) => t.type === "code_inline" && t.content === "UV_THREADPOOL_SIZE") &&
      parts.some((t) => t.type === "text" && /\p{L}/u.test(t.content)),
  );
  const change = prose.some((parts) => {
    const spans = parts.filter((t) => t.type === "code_inline").map((t) => t.content.trim());
    const start = spans.indexOf("false");
    return (
      start >= 0 &&
      spans[start + 1] === "true" &&
      spans.some((s) => s.replace(/\s+/g, " ").replace(/;$/, "") === `const ${flag} = false`)
    );
  });
  return (
    mentions &&
    change &&
    tokens.some(
      (t) =>
        t.type === "fence" &&
        /^(?:sh|bash|shell)$/.test(t.info.trim()) &&
        t.content.trim() === `UV_THREADPOOL_SIZE=1 node ${entry}`,
    )
  );
}

export function guidedPoolRun(block: Record<string, unknown>, next?: Record<string, unknown>) {
  if (block.runnable !== false || next?.type !== "callout" || !Array.isArray(block.files)) return;
  const group = ReadableBlock.safeParse(block);
  const callout = ReadableBlock.safeParse(next);
  if (
    !group.success ||
    group.data.type !== "code" ||
    !callout.success ||
    callout.data.type !== "callout"
  )
    return;
  const { entry, files, language } = group.data;
  if (!entry || !/^(?!-)[\w./-]+\.m?[jt]s$/.test(entry)) return;
  const code = files?.find((file) => file.path === entry)?.code;
  if (!code) return;
  const flag = comparisonSwitch(code, language);
  if (flag && poolInstructions(callout.data.markdown, entry, flag))
    return { entry, flag, callout: callout.data };
}
