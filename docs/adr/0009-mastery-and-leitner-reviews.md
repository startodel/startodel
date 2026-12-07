# 9. Mastery and Leitner review scheduling

## Status

Accepted. [ADR 0013](0013-mastery-auto-raise.md) adds automatic raises to Mastery levels 1 and 2. [ADR 0036](0036-review-level-one-topics.md) sets the retry interval for a partial or weak Practice Quiz at Mastery level 1.

## Context

Reading a Lesson, demonstrating understanding and needing another review are different observations. The same Topic can occur in several Tracks.

## Decision

Record when a Lesson is read. Store Mastery and optional evidence per Owner and Topic. Use levels 0 (don't know), 1 (read), 2 (apply), 3 (explain) and 4 (internals). A Topic without an assessment starts at level 0 in the Track Graph and candidate list.

Keep one ReviewItem per Owner and Topic. Start in Review Box 0. A strong result advances one box up to 4, a partial result stays in the current box and a weak result returns to 0. Schedule the next review from the time of the result using the interval of the **resulting** box.

| Review Box     | 0   | 1   | 2   | 3   | 4   |
| -------------- | --- | --- | --- | --- | --- |
| Days until due | 1   | 3   | 7   | 16  | 35  |

## Consequences

The pure scheduler works in elapsed 24-hour days and needs only the previous box, Verdict and current time. How those instants are presented as due or upcoming is decided in [ADR 0039](0039-review-due-calendar-day.md). The data layer serializes results for the same Topic, including simultaneous first reviews. Originally, every change to Mastery required explicit assessment. Levels 1 and 2 can now rise automatically. Levels 3 and 4 still require explicit assessment.
