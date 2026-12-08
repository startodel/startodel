# 29. Short Public Track URLs

## Status

Accepted. Supersedes the public Track and Lesson URL rules in [ADR 0026](0026-multilingual-tracks.md).

## Context

A reader sharing a Public Track previously needed both the Owner's handle and the Track Slug. Changing the handle changed the link. The unprefixed URL selected the Primary Language, so an English Translation sometimes needed an explicit English prefix.

## Decision

A Public Track has one globally unique Track Slug. Its language prefixes follow the site UI convention. English uses `/t/<slug>` and Russian uses `/ru/t/<slug>`, regardless of the Primary Language. A Lesson appends `/lessons/<id>`. The site's general English-prefix redirect strips `/en` with a 301 for GET and HEAD.

A request for a missing language redirects temporarily (302) to the visible version. A Lesson needs original or translated text in the requested language. When neither site language has a public version, both routes return 404. Page metadata describes the language served. Hreflang and the sitemap include only served versions. English is the `x-default` when visible, otherwise Russian is.

The former author URLs under `/u/<handle>/<slug>` permanently redirect to the short URL in the requested UI language when that version is visible, or directly to the other visible version. Lesson aliases use the languages available for the Lesson. The alias lookup checks the current public handle, publication and Lesson membership. Public Profiles retain their own URLs. The Owner's private Track continues to use `/tracks/<slug>`. Workspace Share links and temporary redirects for other visitors use the same Visible Language rules. [ADR 0037](0037-public-lesson-routing.md) defines ownership precedence and the resolution of copied Lessons.

## Consequences

Sharing a Public Track no longer depends on the Owner's handle. A partial unique index reserves its slug while published. Publishing a second Track or renaming a Public Track into an occupied slug fails and identifies the holder. Unpublishing or renaming releases the previous slug. A private Fork may keep its source's slug because private catalogs still enforce uniqueness per Owner.

Migration `0018_public_track_slugs` creates the index without editing content. If existing Public Tracks share a slug, their Owners must resolve the collision before the migration can succeed.
