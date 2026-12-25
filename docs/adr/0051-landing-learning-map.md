# 51. Follow one Topic through the Landing

## Status

Accepted. Updates the Landing sequence and actions in [ADR 0033](0033-story-pages.md) and [ADR 0050](0050-elevation-and-mastery.md).

## Context

The Landing put a single published curriculum and a repository star ahead of the learning experience. Visitors need to see how a Track works for their subject, including when the catalog has no featured Public Track.

## Decision

Use one local sample Track throughout the Landing. Visitors choose a subject in the hero and inspect any Topic on the Track Graph. At narrow widths the same cards and traces run from top to bottom. Three numbered chapters follow the sample Topic through a Lesson, a Quiz and a Review. Each uses the same `UiLandingStep` layout around `UiChapter`.

Start the sample Topic at Mastery 1. Its one Quiz gives feedback on the first choice. A correct answer selects the Topic and raises Mastery to 2 on both the map and the Review card. Retry or a subject change resets the demonstration. The sample never writes learning data.

Sign-in is the primary action. The secondary action opens the sample Lesson on the same page. Keep the GitHub link and optional star count at the end, alongside links to the featured Public Track and first Lesson when available.

### Public entry for Learning and Boards

The home page now introduces both products before this Track walkthrough. Each entry links to its localized workspace: `/dashboard` for Learning and `/boards` for Boards. The two examples run in the browser without a Session. The Learning example opens the Lesson, Quiz and Review chapters; the Board example lets visitors compare two branches of a published-style explanation without loading a real owner's Board. Only the closing, product-neutral action points to sign-in. Direct product entry relies on the shared routing layer rather than a second sign-in flow.

## Consequences

The Landing and its showcase screen use the same examples in both languages. The public catalog supplies destinations only. A change to the featured curriculum cannot replace the sample or change the chapter order.
