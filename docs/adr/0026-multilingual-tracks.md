# 26. Multilingual Tracks

## Status

Accepted. Supersedes the public URL part of the "Track content language" amendment in [ADR 0016](0016-internationalisation.md). Extends [ADR 0007](0007-topic-graph-and-catalog.md), [ADR 0015](0015-public-read-layer.md), [ADR 0024](0024-lesson-block-edits.md) and [ADR 0025](0025-track-content-checks.md). [ADR 0054](0054-runnable-and-annotated-code-blocks.md) defines Translation alignment for Prediction prompts and Code Notes and [ADR 0055](0055-optional-exercise-practice.md) limits Exercise v2 Translations to learner-facing prose. [ADR 0044](0044-enrollment-replaces-fork.md) replaces Forks with Enrollment. The amendment under Forks records unpublished languages and Track Exercise rows on `get_translation_status`.

## Context

A Track has one content language. An author who wants Russian and English learners to take the same Track has to fork it and keep two copies in sync, each with its own Lessons, Quiz Attempts and Mastery. Search engines then see two unrelated Tracks.

[ADR 0016](0016-internationalisation.md) renders a Public Track in both UI route trees but gives it one unprefixed canonical URL with no language alternates. That is right for one language and wrong for two.

Topics live in the Owner's Topic Catalog and can belong to several Tracks. Lessons belong to a Topic. Blocks have stable ids. Those ids let a translated Block point at its original without copying structure.

## Decision

### One Track, many languages

A Track keeps its `language` as its **Primary Language**. It also has a list of **Available Languages**, which always contains the Primary Language. Other entries come from the Translation Languages, which are `ru` and `en` for now, the same as the UI locales. The model stores language tags as text, so adding a language later is a constant change, not a schema change.

The external agent knows the Primary Language when it builds a Track. It suggests adding the other Translation Language to the learner, and they decide together. The app never calls a language model to translate. Agents write Translations through MCP.

### What is translated

A **Translation** is the learner-facing text of one Track, Topic or Lesson in a language other than its original language. Translations live on the entity that owns the text:

- Track: title, description and audience. The original language of this text is the Primary Language.
- Topic: title, summary and objectives. A Topic has its own original language.
- Lesson: title, summary and Block text. A Lesson has its own original language.

A null translated audience or objectives field falls back to the original. A translated objectives array replaces the whole original list, including when empty. Editing either original field advances its entity’s revision.

Topic and Lesson Translations are shared by every Track that includes the Topic, like the Lessons themselves. Sharing the text does not publish it in another Track. An Owner can explicitly preview an unpublished Translation. In an Enrollment, a Track-scoped read applies only that Track’s Available Languages. A standalone Topic or Lesson needs at least one active Enrollment in a member Track offering the language. Removing a language or leaving the last such Track hides the Translation on the next read, without changing progress.

A new Topic takes the language passed to `upsert_topics`, then the Primary Language of the Track it is attached to in the same flow, then the Owner's preferred UI language, then the title rule of ADR 0016. A new Lesson takes the language passed to `create_lesson`, otherwise its Topic's original language. The Lesson's original language therefore normally matches the Primary Language of the Track it was created for. A reused Topic can have a different original language from a new Track's Primary Language. In that Track, its text needs a Translation into the Primary Language like any other language.

Translatable fields per Block type:

| Block         | Translated                                                                                                                                                                   | Taken from the original                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `theory`      | `title`, `markdown`                                                                                                                                                          | id, type, position                                                                                                   |
| `code`        | `title`, `prediction`, `explanation`, Code Note text                                                                                                                         | source, language, paths, file order, entry, runtime, anchors                                                         |
| `comparison`  | `title`, `beforeTitle`, `afterTitle`, `explanation`; `before` and `after` except for recognized code languages                                                               | `labels`, `language`; code `before` and `after`                                                                      |
| `diagram`     | `title`, `caption`, `source` with the same nodes and edges                                                                                                                   | diagram type; the agent keeps the shape                                                                              |
| `callout`     | `title`, `markdown`                                                                                                                                                          | `variant`                                                                                                            |
| `link`        | `title`, `note`                                                                                                                                                              | `url`                                                                                                                |
| `video`       | `title`, `note`                                                                                                                                                              | `url`                                                                                                                |
| `quiz`        | question `prompt`, option `text` and `feedback`, `explanation`, `title`                                                                                                      | number of questions, number and order of options, `correctIndex`                                                     |
| `exercise`    | `title`, `prompt`, `solution`, `hints`                                                                                                                                       | `starterCode`, `language`, `requiredForPracticeCompletion`                                                           |
| `exercise` v2 | `title`, `introduction`, statement prose (`goal`, `requirements`, `examples`, `constraints`), `instructions`, Check `title` and `onFail`, hint text, `explanation`, `rubric` | files, `kind`, `difficulty`, `capstone`, `runtime`, `command`, `estimatedMinutes`, ids, hint tiers, Check visibility |

A Code Block Translation can repeat the original program or omit its source. Match Code Notes by file path, position and anchor. Translate `prediction` only when the original has one. For a Block with a Prediction or Code Notes, record the original Block Hash. A mismatch restores the original Prediction prompt, lead and Code Notes together, even if a different edit has refreshed the Lesson Translation.

Code, identifiers and established technical terms stay as in the original, also inside translated Markdown. A translated Block is keyed by the original Block id and must have the same type. A Quiz translation must keep the number of questions and the number and order of options, so a Quiz Attempt means the same thing in every language. A write that breaks these rules is rejected.

The reader builds a translated Lesson from the original: original order, structure and non-text fields, with translated text for each Block that has it. A Block with no translated text shows its original text. A translated Block whose id no longer exists in the original is ignored.

### Staleness

The original of each Track, Topic and Lesson has a **revision** number. Every write that changes the original's text or Blocks increments it. Each Translation records the revision it was made from. A **Stale Translation** is one whose recorded revision is lower than the original's current revision. Any write to a Translation records the current revision, which clears staleness for the whole Translation. An agent refreshing a Stale Translation therefore checks all of it, not only the Block it fixes.

Staleness is tracked per entity, not per Block. Any edit to a Lesson's original, including a Code Block fix, marks all of its Translations stale. The agent then checks the Translation and rewrites what changed. Per-Block tracking is possible later with the same stable ids.

### Learning record

Lesson Progress, Mastery, Quiz Attempts, ReviewItems and soft-lock opens stay keyed by Lesson, Topic and Block id. They are shared across languages. Switching language never resets progress. Grill Questions are written by the agent in the conversation's language and are not translated.

### Reader

The **Reading Language** is the language a Track's content is shown in.

- Signed-in workspace readers use their remembered choice for that Track, otherwise the UI language if it is in Available Languages, otherwise the Primary Language. The Track menu offers a choice when at least two languages are available. The Owner’s choice stays on the Track. Each learner’s choice belongs to their Enrollment and applies only while the language is available. The Programme, Exercises, individual Exercises and Lessons opened from the Track use this same preference.
- Public pages use the language of the URL, as below. Public reads apply stored Translations only for the Track's Available Languages. The switcher links to the other language's URL.

When the Lesson, Topic or Track text has no Translation in the Reading Language, the reader shows the original with a "not translated yet" banner. When the Translation is stale, the reader shows it with an "original updated" banner that links to the original. HTML `lang`, Open Graph and structured data describe the language actually shown.

### Visible languages

A language is a **Visible Language** of a Track when it is in Available Languages and the Track's title and description and every member Topic's title have a Translation, or are originally in that language. The Primary Language is always visible. Only Visible Languages appear in the switcher on public pages, hreflang alternates, the sitemap, and any public list or filter by language. A language in Available Languages that is not yet visible is still selectable by the Owner on the private Track.

### Public URLs (amended 2026-12-01)

[ADR 0029](0029-public-track-urls.md) supersedes this section for Public Track and Lesson URLs.

The unprefixed Public Track URL `/u/<handle>/<slug>` always selects the Primary Language. A Translation adds its language prefix to the same slug. For a `pt-br` or Russian original, the English Translation is at `/en/u/<handle>/<slug>`. For an English original, Russian stays at `/ru/u/<handle>/<slug>`. Public Lessons follow the Track's routing. This preserves original bookmarks when the Owner adds or removes a language and resolves the English URL collision in [#128](https://github.com/startodel/startodel/pull/128) and [#146](https://github.com/startodel/startodel/pull/146).

- Existing `/ru` links to Russian originals still render and point their canonical at the unprefixed URL. Redundant `/en` links to English originals and requests for an unavailable English Translation redirect to the unprefixed URL. Public reads apply Translations only for Available Languages.
- The switcher and language filters link to the selected Visible Language. An unfiltered list links to the Primary Language.
- Each Visible Language is self-canonical. A non-visible Track page points its canonical at the original. Hreflang alternates link all Visible Languages, with `x-default` pointing to English when visible, otherwise the Primary Language.
- Lessons with a missing Translation render the original and point their canonical at its URL. Lesson alternates include only Visible Languages with original or translated text, including Stale Translations. The sitemap lists each canonical Track and Lesson URL once with the same alternates. A single language has no alternates. When English is unavailable, a reused English Lesson shown as fallback stays discoverable at the unprefixed URL.

### Checks

`check_track` adds two warnings for each Available Language, including the Primary Language when an original differs from it:

- `translation_missing`: a Track text, Topic or Lesson has no Translation in that language. The issue carries `language`, and `topicId` or `lessonId`.
- `translation_stale`: a Translation is stale. Same fields.

The warnings leave `ok` true and do not block publishing, as in ADR 0025. Removing a language from Available Languages hides it and keeps its Translations.

### MCP

- Existing Tools take an optional `language`: `get_track`, `get_track_graph`, `get_topic`, `list_topics`, `get_lesson`, `list_lessons`, `update_topic`, `update_lesson`, `update_lesson_block`, `edit_lesson_blocks`. Reads return text in that language, falling back to the original, with a `translation` status per entity: `original`, `up_to_date`, `stale` or `missing`. A write with the original language, or with no `language`, writes the original and increments its revision. A write with another language writes the Translation.
- Structure belongs to the original. `insert_lesson_block`, `delete_lesson_block`, `move_lesson_block`, `move_lesson` and `insert`, `delete` and `move` ops in `edit_lesson_blocks` reject a `language` other than the original's. `move_lesson` can place a Lesson in another Topic of the same Owner when that Topic's original language matches the Lesson's. The move does not increment the revision, because the text and Blocks are unchanged, so Translations do not become stale. `delete_lesson` removes that Lesson's Translations with the Lesson.
- `create_lesson` and `upsert_topics` take `language` as the original language of the new entity.
- `update_track` keeps `language` as the Primary Language. It adds `availableLanguages` and a `translation` object (`language`, `title`, `description`, `audience`) for the Track's own text. Changing the Primary Language to a language that already has a Track Translation is rejected until that Translation is removed.
- A new read-only Tool, `get_translation_status`, takes a Track and an optional language. It returns the Visible Languages and, for the Track text, each Topic and each Lesson, the status per Available Language and the Block ids that have no translated text. Owners may also pass a supported unpublished language, and the report includes Track Exercise rows. See the amendment under Forks.

The agent guide says: suggest other languages when building a Track, translate with these Tools, and after editing an original, refresh its Translations and call `check_track`.

### Forks

A Fork copies the Track's Available Languages and Track Translation, and the Topic and Lesson Translations of every Topic and Lesson it copies, with their recorded revisions and the originals' revisions. Each new Topic takes its title and summary from the source Topic in its Original Language, including when the public page shows a Translation into the Track's Primary Language. A Topic reused by slug in the recipient's catalog keeps the recipient's text and Translations, as in ADR 0015.

**Historical ([ADR 0044](0044-enrollment-replaces-fork.md)).** Enrollment replaced Forks. A learner studies the author's Track and reads its languages and Translations in place.

**Amendment.** `get_translation_status` also lets an Owner pass a supported unpublished language and inspect a draft Translation. Owners receive Track Exercise rows in position order with the same four statuses: `original`, `up_to_date`, `stale` or `missing`. An enrolled learner may request only an Available Language and does not receive those rows.

### Data model sketch

Names are indicative. The implementation PR decides final names.

- `tracks`: `language` stays (Primary Language). Add `available_languages text[] not null`, `revision integer not null default 1`, `reading_language text null` for the Owner's remembered choice.
- `topics`: add `language text not null`, `revision integer not null default 1`.
- `lessons`: add `language text not null`, `revision integer not null default 1`.
- `track_translations`: `user_id`, `track_id`, `language`, `title`, `description`, `audience`, `source_revision`, timestamps. Unique on `track_id, language`.
- `topic_translations`: `user_id`, `topic_id`, `language`, `title`, `summary`, `objectives jsonb`, `source_revision`, timestamps. Unique on `topic_id, language`.
- `lesson_translations`: `user_id`, `lesson_id`, `language`, `title`, `summary`, `blocks jsonb` (translated fields keyed by Block id), `source_revision`, timestamps. Unique on `lesson_id, language`.

Translation tables use composite Owner foreign keys with cascade delete, as in [ADR 0011](0011-composite-ownership.md). The server rejects a Translation in the entity's own original language.

### Migration

Existing content becomes the original. `available_languages` is set to `{language}` for each Track. A Topic takes the Primary Language of its earliest-created Track, otherwise the title rule of ADR 0016. A Lesson takes its Topic's language. Revisions start at 1. No Translation rows are created. Existing unprefixed links continue to serve the original.

## Consequences

An author keeps one Track, one Topic Graph and one learning record for every language. Agents translate and refresh, and `check_track` shows what is missing or stale. Search engines see language versions of one Track linked by hreflang. Untranslated Lessons do not compete with their originals.

Every original write now bumps a revision, so a small fix marks Translations stale until an agent refreshes them. Readers can see a mix of languages in one Track while Translations are missing. The reader and public projections join a Translation for every Track, Topic and Lesson read.

## Alternatives considered

- **A separate Track per language.** Works today with Forks. Rejected: two learning records, two graphs to keep in sync, no shared progress, and search engines see unrelated pages.
- **A slug per language.** Better-looking localized URLs. Rejected: more slugs to allocate and keep unique, harder redirects, and the UI locale prefix already says the language.
- **A translate button in the app.** Rejected: the app would call a model, which the product avoids today. A server-side model is a separate paid option on the roadmap. The learner's own agent already writes content through MCP and can translate with the same context.
- **Per-Block staleness.** More precise. Deferred: per-entity revisions are simpler, and stable Block ids allow it later.

## Amendment — Source alignment for Quiz Translations

On a Translation write, record a source signature in each translated question. Without option feedback it equals the Question Hash. With feedback it hashes the Question Hash and each original option’s feedback in order, including null for absent feedback. Translate feedback wherever the original supplies it. Each translated Question Variant also stores a signature of its effective original prompt and snippet. Both signatures live in the existing Block Translation JSON. Readers compare each signature at its authored position. A question mismatch restores its original prompt, ordered options with feedback, explanation and Question Variants together. A variant mismatch restores that variant’s original wording. Matching questions and other translated Blocks remain readable in a Stale Translation.

In the Lesson reader, saved Quiz result and Practice Quiz, authored prompts and options carry the language of the question actually shown. An explanation or Question Variant prompt that falls back separately carries the Original Language. Confidence and other interface labels use the UI locale.

For older unsigned questions and variants, trust the text only when the Translation’s recorded source revision equals the current Lesson revision. Updating another field of a stale unsigned Translation preserves the Quiz fallback until the Quiz text is rewritten. Forks copy these signatures and revisions with the original Lesson. Lesson and Practice checks bind the presentation to the original and Translation versions. Grading and evidence use the original question.

A translated Question Variant takes its snippet from the original variant, or from the primary question when the variant has no snippet of its own. A Translation may omit code or repeat that exact language and source. Readers ignore code stored in historical Translations.

## Amendment — Write a Lesson and one Translation together

Separate original and Translation commits expose a Stale Translation between them. The optional `translation` on `update_lesson` supplies one complete replacement against the proposed original. Require explicit ids to keep previews reproducible. Check field coverage with the same rules as `get_translation_status`. An actual original change advances the revision once, including a change back to earlier text. Unchanged original content keeps the revision and original rubrics.

Lock the Owner’s Lesson and compare `expectedRevision`. A Translation edit alone does not advance this revision, so compare `translation.expectedHash` with the stored Translation under lock as well. Hash the stored text, Terms, Block overlays, language and source revision, with a separate value for a missing row. The Owner can take the guard from a translated `get_lesson` read or from the paired preview. Both writes use one transaction. A paired preview stages both edits in that transaction, reads the proposed original and Translation together for Lesson diagnostics, then rolls back both edits. A translated `get_lesson` reads both rows in one snapshot.
