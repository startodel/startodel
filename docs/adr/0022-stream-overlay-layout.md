# 22. Stream overlay layout

## Status

Accepted. Extends [ADR 0017](0017-design-system.md) and [ADR 0020](0020-shared-screen-components.md).

## Context

A public page is captured in OBS during a stream. It shows a short pitch, the current goal and the roadmap grouped as Done, Now and Next. The `app`, `site` and `focus` layouts all include navigation, a header or a footer. That chrome would appear in the capture.

The words change rarely and are the same for every visitor. Fetching them from GitHub at request time would add a dependency the capture does not need.

## Decision

`/overlay` uses an `overlay` layout. The layout renders `UiRoot` and the page, and nothing else: no header, no footer, no navigation.

`UiStreamOverlay` owns the canvas. It forces the dark theme, sets type for a 1920×1080 frame, and gives Done, Now and Next a different mark and a word. The page and its mock screen both render that component and carry no styles of their own.

The pitch, the goal and the roadmap items live in the `overlay` messages of both catalogs. The page is public, with the same cache and locale rules as the Landing and the legal pages.

## Update: Live study widget (#550)

The public routes now compose a transparent, bottom-right column above the webcam rather than the original roadmap. Use a 380×720 OBS Browser Source; add `?demo=1` for a localized preview without learner data. The live widget polls `/api/public/overlay` every ten seconds. The public projection coalesces concurrent readers for five seconds and includes private and invite-only activity without titles (#553). Lessons in mixed-visibility or unattached Topics use the same title-free projection. A private event shows a handle only for a public profile that enables private activity and either learning progress or the activity heatmap. Revealing a solution is study activity but not a verified exercise solve: only a `solved` outcome counts as a completion or feed item. Profile opt-ins govern handles, not aggregate counts. No private events or per-user data are used by the demo.

## Original consequences

A fourth layout exists for this capture surface. Pages a person navigates still use `app`, `site` or `focus`.

Changing the roadmap means editing the catalogs, not a runtime request. The showcase screen `/design/screens/overlay` shows the same component.
