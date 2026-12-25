import {
  lessonTermOccurrences,
  normalizedTerm,
  type LessonBlocks,
  type LessonLanguageStatus,
  type LessonTerms,
  type TrackCheckIssue,
} from "@startodel/core";

type Text = { blocks: LessonBlocks; terms: LessonTerms };
type Findings = {
  issues: TrackCheckIssue[];
  languages?: LessonLanguageStatus[];
  terms: LessonTerms;
};

// Match within a single Lesson and Track. Wording (including the title, line
// lengths and issue messages) is not an identity. Term indexes can move.
function references({ issues, terms, languages }: Findings) {
  return issues.map(
    ({
      code,
      severity,
      language,
      blockId,
      stepId,
      questionIndex,
      optionIndex,
      patchPath,
      untaughtTerms,
    }) => {
      const termPath = patchPath?.match(/^terms\[(\d+)\]$/);
      const termId = termPath && terms[Number(termPath[1])]?.id;
      const missing =
        code === "translation_missing" && patchPath === "terms"
          ? languages?.find((row) => row.language === language)?.untranslatedTermIds
          : undefined;
      return {
        code,
        severity,
        language,
        blockId,
        stepId,
        questionIndex,
        optionIndex,
        patchPath,
        ...(termId && { termId }),
        ...(missing?.length && { untranslatedTermIds: missing.toSorted() }),
        ...(untaughtTerms && { untaughtTerms }),
      };
    },
  );
}

type Reference = ReturnType<typeof references>[number];

function identity(issue: Reference) {
  return JSON.stringify({
    ...issue,
    patchPath: issue.termId ? undefined : issue.patchPath,
    untaughtTerms: issue.untaughtTerms
      ?.map(({ term, variantIndex, optionIndex }) =>
        JSON.stringify([normalizedTerm(term), variantIndex, optionIndex]),
      )
      .sort(),
  });
}

export function compareDiagnostics(before: Findings, after: Findings) {
  const previous = references(before);
  const candidate = references(after);
  const remaining = Map.groupBy(previous, identity);
  const matched = new Set<Reference>();
  const preexisting: Reference[] = [];
  const introduced: Reference[] = [];
  for (const issue of candidate) {
    // Consume at most one previous occurrence, even for identical references.
    const prior = remaining.get(identity(issue))?.pop();
    if (prior) matched.add(prior);
    (prior ? preexisting : introduced).push(issue);
  }
  return {
    preexisting,
    introduced,
    resolved: previous.filter((issue) => !matched.has(issue)),
    blocking: candidate.filter((issue) => issue.severity === "error"),
  };
}

function spellings({ blocks, terms }: Text) {
  const matches = new Map<string, { blockId: string; spelling: string }>();
  lessonTermOccurrences(blocks, terms, (index, id, spelling) => {
    matches.set(id, { blockId: blocks[index]!.id, spelling });
  });
  return (id: string) => {
    const term = terms.find((item) => item.id === id);
    return term
      ? { term: term.term, aliases: term.aliases ?? [], match: matches.get(id) ?? null }
      : null;
  };
}

// Run the reader's matcher on the complete glossary (overlapping spellings
// compete). Report only Terms with an unused warning, once across all Tracks.
export function termEvidence(
  before: Text,
  after: Text,
  tracks: ReturnType<typeof compareDiagnostics>[],
) {
  const ids = new Set<string>();
  for (const { preexisting, introduced, resolved } of tracks)
    for (const issue of [...preexisting, ...introduced, ...resolved])
      if (issue.code === "lesson_term_unused" && issue.termId) ids.add(issue.termId);
  if (!ids.size) return [];
  const original = spellings(before);
  const proposed = spellings(after);
  return Array.from(ids, (termId) => ({
    termId,
    before: original(termId),
    after: proposed(termId),
  }));
}
