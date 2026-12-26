# 87. Self-contained Code Block experiments

## Status

Accepted. [Readers](https://github.com/startodel/startodel/pull/718) and [panel](https://github.com/startodel/startodel/pull/719) precede the separate writer release.

## Context

[ADR 0054](0054-runnable-and-annotated-code-blocks.md) gives a Code Block a short lead and line-level notes. Neither gives readers a place to follow a whole edit and interpret it while looking at the program. Instructions after the Block send readers back up the Lesson. Later Theory that assumes a particular run leaves readers who skipped it behind.

## Decision

Keep the essential reasoning in the Lesson feed. A runnable Code Block in effective `edit-code` mode may have an optional `experiment` object. Both fields are nonblank Markdown, each bounded at 1,000 characters. Each counts once toward Lesson text. Omission adds no default, changes no legacy hash and leaves Prediction and Code Notes as they are.

- `instructions` gives the exact action in the editable copy, including any reset and the observation to compare. Keep the lead short. Use Code Notes to trace particular lines.
- `interpretation` explains the comparison conditionally. In the panel, let the learner reveal it manually even without pressing **Run**. Never infer what they ran or saw. For example, replacing a callback-based `readFile` with `readFileSync` also requires changing the import and using the returned value. Explain which operation must now finish before the next statement can run.

This adds no attempt, score, saved learner state or Runner input. The authored program still determines output verification. A Translation can supply both fields only where the original has them. Bind the pair to the original Block Hash even without notes or a Prediction. Missing, malformed or stale pairs fall back together and count as missing coverage. Apply the overlay before stripping Expected Output from a public reading.

Full readings include both fields. The cold review view and `exclude: ["solutions"]` omit the interpretation. For a Block with an experiment, the existing `check_track` replay must quote its own visible instructions in the chosen language. Keep the revision, hash, visibility and reading snapshot checks. Without this field, replay still uses a lead, Theory or Callout.

## Consequences

The existing JSONB columns need no migration. Older strict readers reject the field. Older replacements can erase it even with a current revision. Follow the [reader-first rollout](../deploy.md#rolling-out-code-block-experiments). Under the content locks, the reader release rejects adding, changing or removing an experiment, including a Translation binding or a cascading content deletion. Moving a Block or editing unrelated content preserves the pair. Account erasure retains its existing privacy semantics.

Even after enablement, omission in a replacement cannot clear an existing pair. Reread and retain it, or patch only the intended text. To clear it deliberately, patch the original with `set: { experiment: null }` or explicitly delete the Block. The null is an edit instruction only. When the program changes, revise its instructions or clear and revalidate the experiment before adding it again. A Translation must be checked against the new original before its experiment can be shown again.
