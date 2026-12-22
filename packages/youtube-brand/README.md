# @startodel/youtube-brand

Render chapter rails, animated captions and end cards for Startodel videos. The TypeScript kit includes fonts, Twemoji, logo exports and OBS overlays.

Start with the [channel workflow and media kit](../../docs/design/MEDIA.md). Run `pnpm media --help` for thumbnails, video openers and Boosty covers. [YouTube](../../docs/design/YOUTUBE.md) defines the existing caption and end-card styles.

## Horizontal excerpts

Run from the repository root. Place the PNG at (0, 0) above a matching screen and camera layout at 100% scale.

```sh
pnpm exec youtube-brand chapter --layout 1280x720 --label Глава --ordinal 1 --title "Цикл событий" --still chapter.png
```

For 1080p pass `--layout 1920x1080`. Add `--rail-only` for just the opaque panel. See [placements, ready PNGs and full-frame previews](../../docs/design/YOUTUBE.md#horizontal-excerpts).

## Vertical quick start

Save the following as `words.json` in the repository root. Times are in seconds.

```json
[
  { "text": "этот", "start": 0.2, "end": 0.5 },
  { "text": "курс", "start": 0.5, "end": 1.0 }
]
```

Run this command from the root to see `ЭТОТ` and the active word `КУРС` on a copper pill with 📚.

```sh
pnpm exec youtube-brand captions --words words.json --still frame.png --time 0.7
```

For video, supply a 1080×1920 `short.mp4` with audio and install `ffmpeg` and `ffprobe`.

```sh
pnpm exec youtube-brand captions --words words.json --input short.mp4 --out short-captioned.mp4
pnpm exec youtube-brand endcard --preset boosty --still card.png
pnpm exec youtube-brand endcard --preset github --out endcard.mp4
pnpm exec youtube-brand append --body short-captioned.mp4 --card endcard.mp4 --out final.mp4
```

Run `pnpm exec youtube-brand --help` for all options. Available presets are `github`, `node`, `boosty`, `donate`, `subscribe` and `comment`.

`--background none` keeps a caption PNG transparent. The default still fills `#141413` so the cream type is visible. If `--still` and `--out` are both set, only the still is written.

To crop a 1920×1080 recording, see [Vertical video](../../docs/design/YOUTUBE.md#vertical-video).

## Programmatic use

```ts
import {
  captionEvents,
  renderChapterStill,
  renderCaptionStill,
  renderEndCardStill,
  END_CARD_PRESETS,
} from "@startodel/youtube-brand";

const events = captionEvents([{ text: "курс", start: 0.2, end: 0.8 }]);
const overlay = await renderChapterStill(
  { label: "Глава", ordinal: 3, title: "Как работает Promise.all" },
  "1920x1080",
);
const still = await renderCaptionStill([{ text: "курс", start: 0.2, end: 0.8 }], 0.4);
const card = renderEndCardStill(END_CARD_PRESETS.github, 3);
```

`drawChapterRail`, `drawCaptionFrame` and `drawEndCardFrame` take a `Pen` (a small Canvas2D surface). They do not open files or call ffmpeg, so a browser preview can supply its own pen later. The Node entry points use `@napi-rs/canvas` for stills and `ffmpeg` / `ffprobe` for video. `chapterLayout("1920x1080")` returns the screen, rail and camera rectangles. Pass `true` as the third argument to `renderChapterStill` to export the rail alone.

## Assets

Resolved from this package, not from a machine path:

- `assets/fonts/` — Montserrat Black and ExtraBold, Martian Mono Condensed Bold and Medium, Onest ExtraBold and SemiBold
- `assets/emoji/` — the eleven Twemoji PNGs the captions use
- `assets/brand/logo.svg` — the complete light product logo for chapter rails
- `assets/chapters/` — ready-to-place rail PNGs
- `assets/brand/startodel-icon-*.png` — legacy icon exports
- `assets/overlays/layout.html` and `lower-third.html` — 1920×1080 OBS overlays on the light board

### OBS setup

Use the [scene guide](../../docs/design/MEDIA.md#obs) at 1920×1080 or 1280×720. Align the content on the left, the real Startodel `/overlay` Browser Source at the top right and the webcam below it. The guide marks the slots. Add `#live` to its local URL to hide the guides under the sources. A horizontal excerpt replaces only the top-right widget with its chapter.

Keep the local font paths intact. The optional `lower-third.html?lesson=Event%20loop` belongs to a separate full-screen scene. It embeds the complete light product logo. Run `node packages/youtube-brand/examples/media.mjs` after a local web build with the lab database available for both scene sizes and their 360px proofs.
