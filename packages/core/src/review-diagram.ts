// Only project drawing syntax whose visible labels and relationships we
// understand. Never return Mermaid markup, comments or hidden identifiers.
export function diagramFields(
  source: string,
): { fields: Record<string, string>; legacySource?: string } | undefined {
  const [header, ...lines] = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("%%"));
  if (!header || !lines.length) return;
  if (header === "sequenceDiagram") {
    const fields = sequence(lines);
    return fields && { fields };
  }
  if (/^(?:graph|flowchart) (?:TD|TB|LR|RL|BT)$/.test(header))
    return flowchart(header.slice(-2), lines);
}

// mermaid-frame.html fixes the edge limit at 100. Count every link of a
// chain. A shape is significant, as is the distinction between two nodes
// that happen to carry the same text.
const reservedNode =
  /^(?:graph|flowchart|subgraph|end|style|linkStyle|class|classDef|interpolate|click|href|call|accTitle|accDescr)$/;
function flowchart(direction: string, lines: string[]) {
  // The flowchart renderer collapses runs of spaces in SVG text.
  const caption = (text: string) => text.trim().replace(/ +/g, " ");
  const labels = new Map<string, string>();
  let rectanglesOnly = true;
  const nodes = new Set<string>();
  const edges: [string, string, string | undefined][] = [];
  for (const line of lines) {
    // Mermaid consumes this phrase even inside a quoted label.
    if (/direction\s+(?:LR|RL|TB|BT|TD)/.test(line)) return;
    const parts = line.split("-->");
    if (
      parts.length < 2 ||
      edges.length + parts.length - 1 > 100 ||
      /(?:^|[>\s|])[xo]-->/.test(line)
    )
      return;
    let previous: string | undefined;
    for (const raw of parts) {
      const part = raw.trim();
      const match = /^(?:\|([\p{L}\p{N} .,!?_-]+)\|\s*)?([A-Za-z]\w*)/u.exec(part);
      if (!match) return;
      const [, arrow, id] = match;
      const shape = part.slice(match[0].length);
      if (!id || reservedNode.test(id) || (arrow && (!previous || !arrow.trim()))) return;
      nodes.add(id);
      if (shape) {
        const pair = shape[0]! + shape.at(-1)!;
        if (!["[]", "{}", "()"].includes(pair)) return;
        const label = shape.slice(1, -1);
        const quoted = label.startsWith('"') && label.endsWith('"');
        // Punctuation can be a shape delimiter or an edge token. In
        // particular, B(-2) fails in Mermaid while B("-2") renders.
        if (!quoted && !/^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,!?_:-]*$/u.test(label)) return;
        const text = quoted ? label.slice(1, -1) : label;
        if (!text.trim() || !/^[\p{L}\p{N}\p{M} .,!?_:()+/=-]+$/u.test(text)) return;
        if (pair !== "[]") rectanglesOnly = false;
        const visible =
          pair === "[]" ? text : pair === "{}" ? "{" + text.trim() + "}" : "⟮" + text.trim() + "⟯";
        if (labels.has(id) && labels.get(id) !== visible) return;
        labels.set(id, visible);
      }
      if (previous) edges.push([previous, id, arrow]);
      previous = id;
    }
  }
  // Resolve IDs only after the last declaration. Give equal labels distinct
  // local numbers so a loop and an edge between namesakes cannot coincide.
  const original = (id: string) => labels.get(id) ?? id;
  const label = (id: string) => caption(original(id));
  const groups = Map.groupBy(nodes, label);
  const name = (id: string) => {
    const group = groups.get(label(id))!;
    return label(id) + (group.length > 1 ? " #" + (group.indexOf(id) + 1) : "");
  };
  const render = (name: (id: string) => string, text: (value: string) => string) =>
    edges
      .map(([from, to, arrow]) =>
        [name(from), arrow && text(arrow), name(to)].filter(Boolean).join(" → "),
      )
      .join("\n");
  return {
    fields: { direction, source: render(name, caption) },
    // Only for comparing a v1 gap. That profile retained label spacing,
    // did not distinguish namesakes and supported rectangular nodes only.
    legacySource: rectanglesOnly ? render(original, (value) => value) : undefined,
  };
}

// A linear exchange with optional aliases. Descriptions, activations,
// notes, branches and other directives need a different representation.
function sequence(lines: string[]) {
  const participants = new Map<string, string>();
  const messages: string[] = [];
  const reserved =
    /^(?:participant|actor|create|destroy|box|end|as|over|sequenceDiagram|off|note|activate|deactivate|loop|alt|else|opt|par|par_over|and|critical|option|break|rect|autonumber|link|links|properties|details|title|accTitle|accDescr)$/i;
  for (const line of lines) {
    // Consume separators once, then validate the entire remaining label.
    const declaration = /^participant +([A-Za-z]\w*) +as +/.exec(line);
    if (declaration) {
      const id = declaration[1]!;
      const alias = line.slice(declaration[0].length);
      if (!/^[\p{L}\p{N} ._-]+$/u.test(alias)) return;
      if (messages.length || reserved.test(id) || participants.has(id)) return;
      participants.set(id, alias);
      continue;
    }
    const match = /^([A-Za-z]\w*)\s*(-{1,2}>>)\s*([A-Za-z]\w*)\s*:\s*/.exec(line);
    if (!match || messages.length >= 100) return;
    const [, from, arrow, to] = match;
    const text = line.slice(match[0].length);
    if (
      !from ||
      !to ||
      !/^[\p{L}\p{N}\p{M} .,!?_:()+/=-]+$/u.test(text) ||
      /^(?:no)?wrap:/i.test(text) ||
      reserved.test(from) ||
      reserved.test(to)
    )
      return;
    for (const id of [from, to]) if (!participants.has(id)) participants.set(id, id);
    messages.push(
      participants.get(from) +
        (arrow === "->>" ? " → " : " ⇢ ") +
        participants.get(to) +
        ": " +
        text,
    );
  }
  if (!messages.length || new Set(participants.values()).size !== participants.size) return;
  return { participants: [...participants.values()].join("\n"), source: messages.join("\n") };
}
