# Board canvas

Open `/design/components#specimen-board-scene` with the design showcase enabled. This is a free explanation canvas. Continue to use `UiTrackBoard` and `UiTrackTrace` for Topic prerequisites and Mastery.

## Display inputs

`UiBoardCanvas` is a client component. Render it in `UiRoot` with an accessible `label`. Give the host a definite height of at least 25rem. See [the specimen](../../apps/web/app/components/showcase/sections/BoardScene.vue) for a complete controlled example and [the view types](../../apps/web/app/ui-types/board-scene.ts) for the geometry.

- Pass `nodes` with stable IDs, top-left world positions and content. In the default specimen each footprint is 228 × 108. Use `kind` to indicate a question, step, decision, source, finding, outcome or free note. The source folder, finding stack, decision hexagon and outcome capsule retain the same placement footprint. Short display labels get two lines of Literata. Always offer the full label and explanation on selection.
- Pass `edges` with stable IDs, `from`, `to` and content. Use `kind` to distinguish a sequence, conditional branch, parallel work or repair. Vue Flow supplies live positions. The renderer tries facing ports and rounded detours around occupied rectangles. Edges between the same pair share a route with separate ports and lanes in stable ID order, including reverse edges. Each lane has its own hit area and accessible label. Select it to read its explanation. Overlapping endpoints and crowded crossings may still need a human move.
- Content carries plain text `label`, `explanation` and `evidence.kind`. In the default specimen a book and square port indicate an instruction, code and a diamond indicate an observation, a pencil and circle indicate an editorial explanation. Keep the original evidence with the caller. Resolve the selection against that collection to show its source. Never infer a relationship from evidence, wording, language or an ID. The renderer projects only display fields into Vue Flow. Private notes and source metadata stay outside its node and edge data.
- `activePath` contains edge IDs. It emphasizes a route independently of the selected node or edge. Pass a unique node or edge ID as `selected` and handle the ID emitted by `select`. A focus step can supply its `targetId` without changing layout or camera. Use the same ordered data to offer a text view with outgoing links in a workspace.

## Interaction

Apply `move(id, position)` to local state on pointer release or Shift plus an arrow key. Keep objects keyed by ID. Insert new groups at their accepted coordinates without remounting the canvas. If a group needs automatic placement, run Dagre on the new group outside this component. Never send paths, DOM or viewport data as content.

The initial view fits once, with a readable lower zoom bound. The fit control explicitly requests an overview. Use Tab, Enter and Space to inspect elements. The focus ring is stone and route emphasis also changes line weight. Initial placement and fit are immediate. Step transitions and line weight changes respect reduced motion.

`readonly` suppresses movement and resizing. Keep private information outside the canvas.

## Checks

Run `pnpm exec vp test run apps/web/test/board-scene.test.ts`. With the [browser prerequisites](../../CONTRIBUTING.md#browser-screenshots) and a fresh production build, run `pnpm shots --board-scene --deterministic` to exercise the actual design specimen. The fixture lives only in the design showcase.

## Owner workspace

Open **My boards** in the cabinet. **Boards** in the workspace header returns to the list. Select the current title to rename the Board. Enter saves and Escape cancels. The account menu contains the theme and language settings. A public reader has both controls in the header.

Open **Add card** (+) and select a type to start writing in the nearest free space to the centre of the view. For a particular area, select **Choose position**, click or tap an empty spot, then select the type there. Escape cancels the picker without changing the Board. Enter in the title moves to the explanation. Enter there inserts a line break. Use the check mark, Ctrl/⌘ + Enter or leave the card to save both fields. An incomplete draft stays local. Escape or the cross cancels it. Double-click a saved card, press F2 on it or tap the pencil in its explanation to edit it in place. The same editor opens from the outline. Its type selector changes a saved card’s kind. A conflicting draft stays available to copy until you discard it and reopen the saved version.

Drag a card or focus it and press Shift with an arrow key. The outline lists focus steps, cards and their outgoing connections. Select **Start explanation** to open the first step, then use the previous and next buttons. Left and right arrow keys also work directly from the overview. Each step frames a saved card or both ends of a connection and shows the authored text immediately. Track the step ID separately from the graph selection. Consecutive steps may refer to the same target without moving the camera. Opening a card in the overview leaves the step sequence inactive. During a step, opening another object or following a connection keeps the step number. The arrows continue from that step. Clicking or tapping empty canvas, **Overview**, Escape and the close button return to the pan and zoom from before the first step. Panning keeps the explanation open. Full screen changes the browser view. **Fit** frames the graph without changing any saved positions. The controls remain available throughout.

The `workspace` option uses the same canvas, edges and nodes with footprints from `boardShapes`. A standalone question is a movable heading. Connected questions, sources, plans and findings use distinctive silhouettes. Branch notes show the text of the incoming connection. Connections meet the silhouette at the centre of each side. A repair loop prefers ports clear of the main sequence. A short first line of a multi-line explanation serves as the caption. The inspector always shows the complete explanation, including the first line, regardless of canvas zoom. On a phone it scrolls above the zoom and step controls. Use the line legend to highlight a saved relationship type. Press the same key again to clear the filter. Selecting a card highlights the connections entering and leaving it. No graph or narrative is generated for an empty Board.

Select a card and drag any edge or corner to [resize it](../adr/0079-board-card-size.md). Escape cancels the gesture. A focus step keeps the handles hidden until the Owner selects the card for inspection. With the selected card or its inspector focused, press Alt + Shift and an arrow key to change its width or height by eight Board units. The new box stays in place during Agent edits. Undo the resize in **Recent changes** to recover the previous size. The first resize of a card can be undone to return to its natural size. Public versions and Lesson previews show the saved size without handles.

The Owner can send a workspace link to an [already connected Agent](../adr/0077-board-learning-tools.md) or ask it to create a Board and open the returned link. Use the ordinary workspace for both paths. Recent changes identifies Agent edits. The Owner can undo a safe batch there even after disconnecting the Agent.

The saved Board list contains summaries only. Show an ID suffix for repeated names. The grid icon represents the Board type. It does not preview the contents.

The workspace uses the Owner-only `GET /api/boards/:id/scene` projection for hydration, live updates and save reconciliation. Selecting a card or connection shows its explanation without loading source details. The scene indicates which items have a private note. Only opening that note in the overview requests `GET /api/boards/:id/notes/:item` for the selected item and checks the returned revision. Keep notes out of the entire walkthrough, including manual inspections during a step. The full Session document retains the original evidence. The tab keeps a viewport, selection and step position per Owner and Board. Pass that viewport as `initialViewport` on remount and listen for `viewport` to remember completed pans and zooms. For reloads the history entry holds only the overview coordinates, the window size and a key matching this Owner and Board. Do not apply a new camera on receipt of a revision.

A pending write owns its Board ID, request ID, base revision and operation until reconciliation. Retry an uncertain POST unchanged. After a receipt, retry only the GET. A conflicting title keeps the draft beside the saved name until the Owner discards or resubmits it. Switching Boards, changing language and signing out wait for pending writes.

For the private product journey, run `pnpm shots --board-workspace --deterministic` after a production build. It uses a local Session and exercises failures after the real handler commits. The list and workspace specimens are at `/design/screens/board-list` and `/design/screens/board-workspace`.

## Measurements in a detail

See [the native specimens](/design/components#specimen-board-measures). `UiBoardDetails` uses `UiBoardVisual` for a fact, two related metrics or a ranked bar chart. The first two use `UiStat`. A pair places each metric on its own warm surface with the first value in copper. The bar lengths come from raw values on a common zero baseline. Labels, exact values, units and context remain readable without color or motion. Use the shared `--s-motion-*` roles for one entry gesture. The accent takes 120 ms and the metrics settle by 4 px in 320 ms. Bars keep their true length throughout the 400 ms emphasis. Stagger entries by 35 ms, with at most two delays. Reduced motion and the hidden measuring paper stay still.

[Comparisons](/design/components#specimen-board-compare) highlight the changed state in copper, align alternatives with equal visual weight and distinguish a benefit from a limitation with a word and a tone. [Tabular examples](/design/components#specimen-board-tabular) use table headers for both axes and place the unit in the column heading. Matrix cell text stands on its own. One object's fields form a definition list. Keep each grid aligned as it settles. All six patterns use the same measurement and continuation path.

[Shares and ranges](/design/components#specimen-board-scales) reserve a common linear axis. Place each share in legend order and list its exact amount, even at zero. Show endpoints, band and marker in the same unit. Emphasize the fixed track once without interpolating positions or numbers. [Callouts and checklists](/design/components#specimen-board-accents) name the intent or status in text. The checklist has no controls. Preserve every assertion in narrow continuations.

[Steps and timelines](/design/components#specimen-board-sequence) keep a visible ordered list. Time labels give exact dates or times. Spacing is ordinal and the card says so. Stagger the copy by at most two increments while keeping the connecting rail fixed. [Relationships](/design/components#specimen-board-relation) show a labelled fork, a transformation with named stages, enclosed peers or a single level of children. Lines sit in reserved gaps and remain decorative. Never route Board edges through these diagrams or add focus targets. At narrow widths switch axes before falling back to the same localized reading order. Reduced motion leaves all marks and text in place.

A visual occupies one block inside the existing paper. Try a clean continuation before switching an oversized block to ordered text. Paginate that text at grapheme boundaries and use the same reading order to restore position on resize. Inspectors retain their existing scrolling. The graphic adds no scroller or focus target. The canvas card and ports stay unchanged.

## Sharing a version

In **Board outline → Public links**, choose the revision to preview. Inspect the read-only canvas and scroll through the full title, cards, connections and ordered steps. The list includes text outside the current viewport. Check it for private information. Source metadata and presenter notes stay private. Confirm the review and accept the current terms if prompted, then choose **Publish this version**. A concurrent change requires a fresh review.

Copy or open a link from **Public links**. Anyone with the link can pan, zoom, inspect cards and follow steps. Editing the private Board leaves earlier versions unchanged. **Revoke link** asks for confirmation and permanently closes that URL. If undo empties the Board, open **Recent changes** to reach **Public links**.

See [ADR 0073](../adr/0073-board-publications.md) for version semantics. The Board workspace walkthrough uses disposable local versions and checks both locales, both themes, phone and desktop readers, and access after revocation.
