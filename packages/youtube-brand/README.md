# @startodel/youtube-brand

Render animated captions and end cards for Startodel videos. The TypeScript kit includes fonts, Twemoji, logo exports and OBS overlays.

The visual rules live in [docs/design/YOUTUBE.md](../../docs/design/YOUTUBE.md). Pictures use the light board only.

## Quick start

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
  renderCaptionStill,
  renderEndCardStill,
  END_CARD_PRESETS,
} from "@startodel/youtube-brand";

const events = captionEvents([{ text: "курс", start: 0.2, end: 0.8 }]);
const still = await renderCaptionStill([{ text: "курс", start: 0.2, end: 0.8 }], 0.4);
const card = renderEndCardStill(END_CARD_PRESETS.github, 3);
```

`drawCaptionFrame` and `drawEndCardFrame` take a `Pen` (a small Canvas2D surface). They do not open files or call ffmpeg, so a browser preview can supply its own pen later. `renderCaptionStill`, `renderEndCardStill`, `overlayCaptions`, `renderEndCardMp4`, and `appendEndCard` are the Node entry points. They use `@napi-rs/canvas` and `ffmpeg` / `ffprobe`.

## Assets

Resolved from this package, not from a machine path:

- `assets/fonts/` — Montserrat Black and ExtraBold, Martian Mono Condensed Bold and Medium, Onest ExtraBold and SemiBold
- `assets/emoji/` — the eleven Twemoji PNGs the captions use
- `assets/brand/` — rounded and square icon exports
- `assets/overlays/layout.html` and `lower-third.html` — 1920×1080 OBS overlays on the light board

Open an overlay from `assets/overlays/` so the font and icon URLs resolve. Pass `?lesson=` to the lower third to set the lesson name.
