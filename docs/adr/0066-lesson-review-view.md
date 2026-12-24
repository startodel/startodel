# 66. Separate a first reading from the author’s Lesson export

## Status

Proposed

## Context

An author can read answer choices, feedback, later explanations and audit results. Even a solutions-excluded export can prime an independent judgment. Session reads include attempts and interactive controls. Neither read describes the evidence available at a particular teaching decision.

## Decision

Offer an Owner-only, read-only MCP Tool for the [first reading profile](../agent-guide/11-content-audit.md#a-first-reading-at-one-block). Keep author and Session reads unchanged. Resolve Track membership, prerequisite order, language visibility, content and Translation overlays in one repeatable-read snapshot. Select Lesson bodies only for a bounded window. Keep required external dependencies in the identity and mark their instruction unavailable. Use the existing Translation rules and a positive list of reader fields. Preserve list counters as the reader displays them. Delimit image labels with brackets, including empty descriptions, and use the Russian interface label for Russian readings and English otherwise. Separate touching link and code labels. Keep strikethrough visible with paired tildes. If an inline token is unsupported, omit the affected field and report incomplete evidence.

In version 2 inspect every authored example tab in display order before any input or Run. Hide the lead and Code Notes for a pending Prediction. Keep the first Quiz prompt and snippet without choices. Project a limited grammar of labeled flowchart edges and linear sequence messages. Preserve visible labels, shapes, direction, participant order and connections while excluding comments and hidden identifiers. Outside that grammar retain the title and accessible caption and mark the evidence partial, even for a drawing that might render successfully.

Return the selected prefix and up to six complete preceding Lessons. For longer histories page backwards through required Lessons in disjoint windows. Limit each page to 96 KiB of Lesson records. Advance past oversized earlier Lessons with an explicit omission. Bind the cursor to the Owner, boundary, language, route and required versions, including Translation replacements. Keep a separate snapshot per page. For a probe requiring distant context, select an ordered subset of earlier required Lessons within the same bounds and preserve that selector with the proposal. History pages never expand a committed packet.

The learner packet carries location references independent of wording. Keep the route back to source IDs and the versioned snapshot in a separate administrative object. Hash the declared scope, ordered dependencies and projected evidence with the canonical content hash. Include Markdown structure and projected diagram relationships so that equal plain text alone cannot establish freshness after a Translation edit. [Lesson rubric hashes](0064-lesson-rubrics.md) cover full originals and cannot stand in for the reading boundary or translated text. An original revision conservatively invalidates its packet even for an edit after the boundary. Changes to later Lessons do not.

## Consequences

A reviewer can cite a passage without receiving author judgments. A subsequent probe review can bind the request, snapshot and cited spans to its own evidence. The Tool stores nothing, checks no answers and changes no scores. Partial evidence cannot establish that omitted teaching is absent. Profile changes require a version change and reader parity tests.

The optional earlier Lesson selector and the review version fit the existing proposal and exposure JSON. No data migration is needed. A v1 snapshot cannot authorize a v2 packet. Previous proposals and frozen evidence remain readable as history. Recheck exposure before relying on old findings. The last continuation is still partial because it lacks the selected prefix.

Bind the probe index cursor to the review version. For a repair compare the cited Block and any immediate neighbor in the original profile. A v1 gap has no recorded profile version. Reconstruct its entry preview or rectangular flowchart labels from the current reading. New file tabs, labels, Code Notes and diagram formatting cannot demonstrate a teaching change on their own. If the old target cannot be compared, leave the gap open. A visible repair can be retested in the current profile, including a Translation edit that preserves the original Lesson revision.
