# YouTube content

Use the light board for captions, end cards, thumbnails and the optional lower third. Keep the palette flat and avoid purple, gradients, glow and glass effects.

The TypeScript kit in `packages/youtube-brand` renders [horizontal chapter rails](#horizontal-excerpts), captions and end cards. It draws on a Canvas2D surface (`Pen`) and uses `ffmpeg` and `ffprobe` for video.

The public capture page at `/overlay` keeps the product dark theme under [ADR 0022](../adr/0022-stream-overlay-layout.md). See the [channel workflow and OBS scene](MEDIA.md#obs) for placement, sizing and the local preview.

## Palette

Use the light values of `--s-ink` and `--s-copper` from [the DS v3 tokens](../../apps/web/app/assets/design/tokens.css). Keep [the renderer](../../packages/youtube-brand/src/tokens.ts) and the [OBS overlays](../../packages/youtube-brand/assets/overlays) in sync with them.

| Role        | Hex       | Use                                           |
| ----------- | --------- | --------------------------------------------- |
| Light board | `#f3f0e8` | End card ground, caption fill, overlay ground |
| Ink         | `#141413` | Caption outline, headlines, overlay text      |
| Copper      | `#B34312` | Active-word pill, mark, primary CTA, rules    |
| Copper edge | `#a5460e` | Pill edge, overlay kickers                    |
| White       | `#ffffff` | Type on the copper pill, raised cards         |

Supporting neutrals on the end card only: hairline `#d9d4c7`, grid `#cdc7b8`, secondary ink `#414b47`, button outline `#d9a37a`. Still the light board.

## Typography

| Family                        | File                              | Use                                        |
| ----------------------------- | --------------------------------- | ------------------------------------------ |
| Montserrat Black              | `Montserrat-Black.ttf`            | Uppercase captions                         |
| Montserrat ExtraBold          | `Montserrat-ExtraBold.ttf`        | Thumbnail display, when Black is too heavy |
| Martian Mono Condensed Bold   | `MartianMono-CondensedBold.ttf`   | End-card wordmark, chapter label & number  |
| Martian Mono Condensed Medium | `MartianMono-CondensedMedium.ttf` | Labels and the end-card tag                |
| Onest ExtraBold               | `Onest-ExtraBold.ttf`             | End-card headlines, overlay titles         |
| Onest SemiBold                | `Onest-SemiBold.ttf`              | End-card button                            |

The product wordmark stays lowercase Martian Mono. Captions are uppercase Montserrat Black. Do not set captions in Literata.

## Horizontal excerpts

For a livestream excerpt, keep one idea visible beside the screen. Run from the repository root after `pnpm install`. Change the layout and chapter copy for each cut.

```sh
pnpm exec youtube-brand chapter --layout 1280x720 --label Глава --ordinal 1 --title "Цикл событий" --still chapter.png
```

Place the PNG at the frame origin at 100% for the duration of the chapter. The screen and camera are transparent. The command only writes a still. For a dedicated OBS image source, add `--rail-only` and place that PNG at the rail origin instead.

| Layout      | Screen at (0, 0) | Rail                 | Camera                 |
| ----------- | ---------------- | -------------------- | ---------------------- |
| `1280x720`  | 936×720          | 344×464 at (936, 0)  | 344×256 at (936, 464)  |
| `1920x1080` | 1404×1080        | 516×696 at (1404, 0) | 516×384 at (1404, 696) |

Check a still from the recording first. If the camera or screen falls outside its rectangle, set the crops in the editor before adding the overlay. Both layouts render from the same 1032×1392 master.

Use the complete light [product logo](../../apps/web/public/brand/logo.svg). Its 189×32 viewBox includes the copper tile, white trace, gap and outlined wordmark. Keep the SVG intact. The old 1024px square export puts a 416px orange trace on a dark tile. In a 44px slot that leaves just 18px for the trace, while a separately typed URL crowds the row. When the product export changes, copy it byte for byte to [the kit](../../packages/youtube-brand/assets/brand/logo.svg) and refresh the PNGs.

Set a short label such as `Глава` and an ordinal from 1 to 99. The copper strip connects them with the trace from the chapter heading in the product. Give the Onest headline one thought in sentence case. At a 360px player width the rail is only 97px wide. Check that the headline reads at a glance. The renderer balances up to four lines, keeps identifiers and units together and rejects copy that would need type below 36px at 720p. Shorten the copy if it does not fit.

### Ready rails

These are native PNGs for the positions above. Select a rail to open it at export size.

<p>
  <a href="../../packages/youtube-brand/assets/chapters/loop-720.png"><img alt="Цикл событий · 720p" width="31%" src="../../packages/youtube-brand/assets/chapters/loop-720.png"></a>
  <a href="../../packages/youtube-brand/assets/chapters/timer-1080.png"><img alt="Почему таймер ждёт 50 мс · 1080p" width="31%" src="../../packages/youtube-brand/assets/chapters/timer-1080.png"></a>
  <a href="../../packages/youtube-brand/assets/chapters/code-1080.png"><img alt="Как работает Promise.all · 1080p" width="31%" src="../../packages/youtube-brand/assets/chapters/code-1080.png"></a>
</p>

For a full-frame review, use the [local lab](../../CONTRIBUTING.md#development-lab) with Chromium and a production build. Run `node packages/youtube-brand/examples/chapters.mjs`. It captures the actual Track Graph, Lesson and Comparison Block from the design showcase and marks camera space with a matte. Inspect `.screenshots/chapters/*-frame.png` at native size and `*-360.png` at phone size. Keep screenshots local.

## Vertical video

1080×1920, 30 fps, yuv420p, SAR 1:1. Audio is 48 kHz stereo AAC at 192 kbps. Aim for a 30–40 s body that ends on a finished thought, then a 3.5 s end card. Check the total against the [25–45 s editorial target](MEDIA.md#from-stream-to-cuts).

Facecam is the top 1080×808. The screen is the bottom 1080×1112. Do not inset the face and do not letterbox it.

For the [1920×1080 scene](MEDIA.md#obs), crop the 516×384 camera from the lower right and keep the screen crop inside the left 1404px. This example centres the screen crop. Move it to follow the relevant code or result.

```
fps=30,setsar=1,split=2[s][c];
[s]crop=1050:1080:176:0,scale=1080:1112:flags=lanczos,setsar=1[sc];
[c]crop=516:384:1404:696,scale=1080:808:force_original_aspect_ratio=increase:force_divisible_by=2:flags=lanczos,crop=1080:808,setsar=1[cm];
[cm][sc]vstack,format=yuv420p
```

For 1280×720, use `crop=700:720:118:0` for the screen and `crop=344:256:936:464` for the camera before the same scale steps. Always check a still and the moving cut first. Recalculate crops for a different source layout.

Center captions on the face at y = 690 px and limit each group to 900 px wide. Use a base size of 108 px, 1.4× for keywords and an 11 px stroke.

## Animated captions

Input is word-level timestamps: `[{ "text", "start", "end" }]`, seconds on the cut. The renderer does not transcribe. Hand-correct the words first. Use the speaker's words.

- Join tokens the recognizer splits: `Node` + `js`, `startodel` + `com`, `event` + `loop`.
- Show the word that is being spoken. A group is one or two words. A brand (`стартодел`, `startodel.com`, `event loop`, `node.js`, `chatgpt`, `claude`) stands alone. Two words join when the gap is under 0.45 s, unless both are 12 characters or longer, or a long word is also a keyword.
- Hold a word at least 100 ms when the gap allows. Cap a runaway end. Never let one word's end cross the next word's start.
- If two words start within 140 ms and the pair lasts more than 300 ms, split that span by character length so neither one flashes.
- A caption group shorter than 120 ms is merged into its neighbour. Overlapping groups are clamped so one ends as the next begins.
- Do not show a word more than about 80 ms after the person has finished it. The group may rest for 0.32 s after its last word, and the copper pill moves off that word when the next one starts.
- Drift against the spoken word stays under 80 ms. Do not leave an empty frame in the middle of a sentence because a word was dropped.

Motion, per word:

- Spring pop over 180 ms (`easeOutBack`, overshoot).
- The group slides up and scales from 0.72 to 1 over 200 ms.
- Each word has a stable tilt within ±4°, a little stronger as it arrives.
- The spoken word sits on a copper pill (`#B34312`) with a `#a5460e` edge and white type.
- Other words are cream `#f3f0e8` with an ink `#141413` outline. A keyword that is not the spoken word is ink with a cream outline, at 1.4×.
- A punch word shakes for 220 ms and zooms slightly. Use `CaptionStyle.punches` to replace the defaults for a clip, for example to emphasize a specific number.
- A matched keyword can carry one of the eleven Twemoji PNGs, drawn beside the word. Pass `emoji: false` to turn that off. `бесплатно`, `бесплатный`, `бесплатная`, and `free` are never accented.

On-screen text is uppercase. `displayForm` strips typographic quotes and em/en dashes. PostgreSQL is shown as `POSTGRESQL`.

## End card

1080×1920, 3.5 s, 30 fps, 48 kHz stereo AAC at 192 kbps. Light board `#f3f0e8`. Copper highlights the mark, dividing rule and primary CTA. Martian Mono for the wordmark and the tag, Onest for the headline and the button.

Motion is a short mechanical slide-up, easing `cubic-bezier(0.2, 0.7, 0.2, 1)`. Corners stay tight (10 px on the button, 4 px on small details). Hairlines, no glow, no heavy pills. A dotted grid fades in over the first 200 ms. The stack stays inside the safe rect: 112 px from the left, 128 px from the right, 168 px from the top, 268 px from the bottom, clear of the player controls.

Copy fields are `line1`, `line2`, `sub` (the button), and `tag`. If `--still` and `--out` are both passed, only the still is written.

## Copy

Approved calls to action:

| Preset      | Use                                                                |
| ----------- | ------------------------------------------------------------------ |
| `github`    | Star `startodel/startodel`                                         |
| `node`      | The Node.js track on startodel.com                                 |
| `boosty`    | Development stream on Boosty, Insider tier, `boosty.to/hmbanan666` |
| `donate`    | DonationAlerts `donationalerts.com/r/hmbanan666`                   |
| `subscribe` | Subscribe, `@kosarev_space`                                        |
| `comment`   | Ask what to take apart next                                        |

The renderer rejects forbidden copy instead of burning it in:

- `бесплатно` or `free`
- a schedule promise such as `каждую неделю`
- typographic quotes (`« » “ ”`)
- an em dash or an en dash
- a Telegram CTA (`t.me/…` or the word Telegram)

Straight apostrophes in names are fine. Commas are fine. Do not upload, do not change video privacy, and do not print tokens or stream keys.

## Thumbnails and overlays

Thumbnails use the same light board, ink, and copper. Montserrat ExtraBold or Black for the promise, Martian Mono for a short label, one copper shape, no second accent. A thumbnail is a still of the idea, not a collage and not a darkened product screenshot with a glow.

Use the [OBS source table and setup commands](MEDIA.md#obs). Content fills the left side. The Startodel activity widget sits above the webcam on the right. Only the widget becomes a chapter in a horizontal cut. The lower third is optional in a separate scene. See the [thumbnail workflow](MEDIA.md#thumbnails) for artwork, unmodified originals and mobile proofs.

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

From code: `captionEvents`, `renderCaptionStill`, `overlayCaptions`, `renderEndCardStill`, `renderEndCardMp4`, `appendEndCard`. Asset paths come from `fontFile`, `emojiFilePath`, `brandFile`, and `overlayFile`.

## Final video checks

1. Cuts start and end on word boundaries, with 150–250 ms of pad, and on a finished sentence.
2. The body ends on a finished thought. The end card does not cover a trailing word.
3. Caption offset against the spoken word stays under about 80 ms, with no flicker and no leftover recognizer garbage.
4. Each join fades audio 30 ms. Format and stream `start_time` are about 0. Audio and video duration differ by under 20 ms on the shipped file, and never by more than 40 ms. A 21 ms video start is AAC priming, not a pass.
5. `append` encodes the join as PCM first, then AAC, so that priming offset is not left on the file.

Loudness for the body is `loudnorm=I=-14:TP=-1.5:LRA=11`, measured and then applied with `linear=true`.
