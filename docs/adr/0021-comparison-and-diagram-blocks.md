# 21. Comparison and Diagram Blocks

## Status

Accepted. Extends [ADR 0008](0008-lesson-blocks.md).

## Context

A Code Block presents one example. Teaching a refactor or correcting a mistake sometimes requires two versions of the same example. A request path or a lifecycle can be easier to follow as a drawing. Both the Owner and a visitor to a Public Track must be able to read these Blocks, including when a drawing fails.

## Decision

Store both Blocks in the existing ordered JSONB array. The shared core schema validates every write. A Comparison Block stores two versions, a language, a label mode and an optional explanation. Each version is limited to 12,000 characters and 200 lines to bound the work of the line diff. The existing diff component supplies the split and unified views.

Authors include a small Diagram Block of each Topic’s mental model. A Diagram Block stores Mermaid source (up to 4,000 characters), a title and a plain-text caption describing the relationships. The content format excludes authored SVG. Supporting it would require a separate server-side sanitizer for markup, styles and referenced resources. Mermaid gives authors an editable, compact description of the same relationships. Source configuration directives and frontmatter are excluded so the application controls rendering.

Pin the web dependency `mermaid` to **12.3.0**. When a drawing first enters the viewport, the browser loads the self-hosted package bundle on demand. Mermaid measures and renders in a temporary sandboxed frame with an opaque origin, strict security, text labels and a limit of 100 edges. The frame's content security policy allows its bundled script and inline styles. It blocks subresource requests from the drawing. The parent passes source as message data and displays the resulting SVG through an image URL. The same image serves the larger view. The renderer uses the active design token colours and regenerates the image on a theme change.

## Consequences

Older Lessons keep their original representation. Both readers use the same Block frame and projection. The title and caption are in the server-rendered page. Readers can expand a successful drawing. If rendering fails, the caption still describes the relationships. Authors edit the Mermaid source through the Lesson authoring tools. A Lesson without a visible Diagram Block incurs no renderer download. Each new rendering uses a short-lived frame so one drawing's configuration and styles cannot affect another.
