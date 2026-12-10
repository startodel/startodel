# 42. Quiz answer signals

## Status

Accepted

## Context

An option index alone gives the same record for a guess and a reasoned choice. Learners also need a way to identify a gap before seeing feedback. Existing clients submit option indices and existing Quiz Attempts may predate question snapshots.

## Decision

Lesson Quizzes, Practice Quizzes and `record_quiz_result` accept either an array of zero-based option indices or an array of response objects in the original order of each Quiz. Every question requires exactly one `choice` or `unknown: true`. A chosen option accepts optional Confidence (`sure` or `unsure`).

Lesson and Practice Quizzes show “I don’t know” as the last radio option after the author’s options. The learner checks a chosen option with either “I'm sure” (`sure`) or “I think so” (`unsure`). Both buttons use the standard secondary control, share a width, and become available when the learner selects an option. Neither is accented, so the choice of Confidence is not visually biased. Selecting “I don’t know” offers a single primary “Answer” button of the same height and of the combined width of that pair, and sends only `unknown: true`. Practice shuffles the author’s options for display and submits choices in the original order. It maps the returned correct index back to the displayed option. The Question Hash includes ordered option text. Editing feedback preserves historical answer matches.

Each Lesson Quiz Block presents its questions one at a time in authored order, using the primary wording and original option order. Its Owner can check one answer against the presented Lesson revision and Translation. Each check returns that question’s verdict, correct option, `optionFeedback` from the chosen authored index when present, and the question explanation. A gap receives only the question explanation alongside its verdict and correct index. The check records nothing. When the last question’s check succeeds, the client automatically submits the full set of responses. The server grades them together and records one Quiz Attempt for that Block. Leaving midway stores nothing.

The Lesson client generates one UUID (`submissionId`) when it submits a finished Quiz Attempt. Retry from the last question’s feedback resends the same responses and UUID. Starting over from the result card gets a fresh UUID on submission. Both the Session endpoint (`POST /api/lessons/{id}/quiz/{blockId}`) and the MCP Tool `record_quiz_result` accept this optional field. Older callers can omit it to record a new Quiz Attempt on every successful call.

The UUID is unique per Owner. The server commits it with the Attempt, the feedback returned to the caller, any Re-ask results and the resulting Mastery in one transaction. For the same Lesson and Block, a repeated UUID returns the original result, even if the Lesson revision or Mastery has since changed. Concurrent deliveries record one Attempt. Only the first delivery contributes Activity or applies Mastery and Review effects.

After submission, focus moves to a monospace label above one divided card. The label names the Quiz, its pass status and the score. Each row uses the step’s read-only question form, including its code and option marks. On a failed Quiz Attempt, missed and unknown answers are expanded. Correct answers collapse to a single prompt with a check and can be opened. On a pass, every row starts collapsed. The selected option shows its own inline feedback. Under the options, a small secondary note shows any supplied Confidence as interface text and renders the explanation as Lesson Markdown, including links. The secondary retry button below the card starts a fresh attempt.

On reload, the result label and Lesson end footer use the recorded score and the same pass threshold as Mastery. Attach question detail only when the snapshot covers every current question and each saved Question Hash matches the question at that position in the Original Language. Use the saved per-question correctness and choices with the prompts, options and explanations in the Reading Language. If any snapshot is missing or mismatched, show the recorded result label, the current prompts collapsed without option marks, and the retry button. [ADR 0041](0041-author-analytics.md) · [ADR 0043](0043-practice-reask-and-question-variants.md)

For example, `[{"choice": 1, "confidence": "unsure"}, {"unknown": true}]` stores `[1, null]` in `quiz_attempts.answers`. Each new question snapshot includes the existing Question Hash, prompt, chosen text and correctness, an `unknown` boolean, and any supplied Confidence. “I don’t know” stores JSON null for both chosen text and correctness.

The score counts correct choices out of all questions. An unknown response counts as incorrect. Choices score the same at either Confidence level. Automatic Mastery 2 requires a passing latest Quiz Attempt on every Quiz in the Topic’s current Lessons. Each Quiz Attempt passes with at least 80% correct on first responses. Levels 3 and 4 and their evidence remain agent assessments under [ADR 0013](0013-mastery-auto-raise.md).

For a Practice Quiz, a perfect score earns strong. If every response is “I don’t know”, or every chosen option is correct and at least one question is unknown, the Verdict is partial. In every other case, at least half the chosen options correct earns partial and fewer than half earns weak. The ReviewItem and Review result retain the score out of all questions. Apply the existing Review Box and level-one retry rules to the derived Verdict.

Re-asks accept the same choice, gap and Confidence signals. Store them separately from the first responses used for the score, Verdict and automatic Mastery assessment. [ADR 0043](0043-practice-reask-and-question-variants.md)

## Consequences

The learner can review a gap with the question’s explanation. An agent can close the gap and ask again or address the misconception behind a confident wrong answer. Author Analytics uses separate denominators for choices and gaps. [ADR 0041](0041-author-analytics.md)

## History

Optional Reasoning shipped with the original decision. We removed it from submissions and stored snapshots because it had no consumer. It may return when a concrete consumer needs it.
