# 66. Separate a first reading from the author’s Lesson export

## Status

Proposed

## Context

An author can read answer choices, feedback, later explanations and audit results. Even a solutions-excluded export can prime an independent judgment. Session reads include attempts and interactive controls. Neither read describes the evidence available at a particular teaching decision.

## Decision

Offer an Owner-only, read-only MCP Tool for the [first reading profile](../agent-guide/11-content-audit.md#a-first-reading-at-one-block). Keep author and Session reads unchanged. Resolve Track membership, prerequisite order, language visibility, content and Translation overlays in one repeatable-read snapshot. Select Lesson bodies only for a bounded window. Keep required external dependencies in the identity and mark their instruction unavailable. Use the existing Translation rules and a positive list of reader fields. Preserve list counters as the reader displays them. Delimit image labels with brackets, including empty descriptions, and use the Russian interface label for Russian readings and English otherwise. Separate touching link and code labels. Keep strikethrough visible with paired tildes. If an inline token is unsupported, omit the affected field and report incomplete evidence. Accept only simple flowcharts within the reader’s 100-edge limit. Unsupported diagrams retain the title and caption with an explicit limitation.

The learner packet carries location references independent of wording. Keep the route back to source IDs and the versioned snapshot in a separate administrative object. Hash the declared scope, ordered dependencies and projected evidence with the canonical content hash. Include Markdown structure and diagram direction and connections so that equal plain text alone cannot establish freshness after a Translation edit. [Lesson rubric hashes](0064-lesson-rubrics.md) cover full originals and cannot stand in for the reading boundary or translated text. An original revision conservatively invalidates its packet even for an edit after the boundary. Changes to later Lessons do not.

## Consequences

A reviewer can cite a passage without receiving author judgments. A subsequent probe review can bind the request, snapshot and cited spans to its own evidence. The Tool stores nothing, checks no answers and changes no scores. Partial evidence cannot establish that omitted teaching is absent. Profile changes require a version change and reader parity tests.
