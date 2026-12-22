# Startodel media kit

Start with the moment the viewer should remember. Pick a format, make one visual promise and check it against the cut. Use the same [product brand](CONCEPT.md#motion-and-brand) across the thumbnail, video and post.

| Deliverable       | Start here                                      | Hand off                                                           |
| ----------------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| YouTube thumbnail | [Hook and artwork](#thumbnails)                 | 1280×720 PNG and short video title                                 |
| Shorts thumbnail  | [Vertical cover](#shorts-thumbnail)             | Separate 2160×3840 PNG or a frame from the cut                     |
| Horizontal video  | [Opening frame and chapters](#horizontal-video) | 1920×1080 title still, screen and camera cut                       |
| Short             | [Vertical cut](#shorts-and-end-cards)           | 1080×1920 MP4 with the existing animated captions and one end card |
| Boosty            | [Post templates and audiences](#boosty-posts)   | 1280×720 cover, copy, link and access level                        |
| OBS               | [Browser sources](#obs)                         | 1920×1080 layout or transparent lower third                        |

These are 360px renders. Select one to open its native PNG.

<p>
  <a href="../../packages/youtube-brand/assets/boards/timeout-thumbnail.png"><img alt="Thumbnail · Таймер врёт?" width="360" src="../../packages/youtube-brand/assets/boards/timeout-thumbnail-360.png"></a>
  <a href="../../packages/youtube-brand/assets/boards/timeout-opener.png"><img alt="Opener · Как работает setTimeout" width="360" src="../../packages/youtube-brand/assets/boards/timeout-opener-360.png"></a>
  <a href="../../packages/youtube-brand/assets/boards/worker-lesson.png"><img alt="Lesson stream · Когда нужен Worker?" width="360" src="../../packages/youtube-brand/assets/boards/worker-lesson-360.png"></a>
</p>

## Shared assets

- [Light logo](../../apps/web/public/brand/logo.svg) · Use the entire 189×32 export with its tile, trace, gap and outlined wordmark. The new boards read it directly. Never trace, type or generate a substitute. The standalone OBS lower third embeds the same SVG. When updating the product logo, copy the complete export into the overlay and run the media tests.
- [Media tokens](../../packages/youtube-brand/src/tokens.ts) · Board `#f3f0e8`, ink `#141413` and copper `#B34312`. Ink and copper come from the light [product tokens](../../apps/web/app/assets/design/tokens.css). Keep the board flat.
- [Bundled fonts](../../packages/youtube-brand/assets/fonts) · Montserrat Black for thumbnail hooks and captions, Onest ExtraBold for titles and Martian Mono Condensed Bold for series and audience labels. Keep [caption and end-card typography](YOUTUBE.md#typography) intact.
- [Artwork](../../packages/youtube-brand/assets/art) · `timer` and `worker` are original SVG illustrations. The [board renderer](../../packages/youtube-brand/src/draw-board.ts) places one subject on the right. [External layers](#private-layers) use transparent PNGs.

Run from the repository root after `pnpm install`. Use a fresh directory per cut or revision. `pnpm media` writes the requested PNG and a separate `-360.png` proof. Existing files are protected. Keep source clips, word timings, screenshots and review exports out of Git.

```sh
pnpm media --help
mkdir -p .screenshots/media/v1
d=.screenshots/media/v1
```

## Thumbnails

Write a short title that names the topic. Let the hook ask the question the picture sets up. Try two or three variations and compare them at phone size. Only promise what the video demonstrates.

| Video title                   | Thumbnail hook  | Short title     |
| ----------------------------- | --------------- | --------------- |
| Почему setTimeout опаздывает? | Таймер врёт?    | Ноль мс. Сразу? |
| Когда Worker ускоряет код?    | Worker быстрее? | Цена Worker     |

```sh
pnpm media thumbnail --lines 'Таймер|врёт?' --art timer --out "$d/timeout-thumbnail.png"
pnpm media thumbnail --lines 'Worker|быстрее?' --art worker --out "$d/worker-thumbnail.png"
```

Use `|` for an intentional line break. Keep one or two lines, with the last in copper. Leave identifiers intact. The renderer measures the bundled type and rejects lines that would need less than 72px (about 20px at 360px).

**Safe areas** in 1280×720 coordinates, from the top left. The logo starts at (64, 56) at 56px high. Text occupies x = 64–648. A single illustration fits a 544px square at (672, 80). Keep the bottom-right 256×96 clear of meaningful detail for the player duration. The opener scales this layout by 1.5.

### Private layers

Keep original portraits, intermediate files, composites and proofs **outside this public MIT repository**, including its ignored directories. The CLI checks real paths for custom inputs and their output directory. Never include these images in issues, PRs or fixtures.

1. Choose an original transparent portrait with an expression that fits the question. If the right expression is missing, request another photo. Never submit the portrait to a generator, reconstruct the person, retouch, mirror, crop, recolour or redraw it.
2. Generate any supporting graphic **separately**. For example, ask for a single mechanical stopwatch in flat ink and copper on a transparent background. Exclude text, logos, people, lighting effects and shadows. Keep the key detail on the left, clear of the portrait. Reject extra subjects. Use the original illustration alone if the two compete.
3. Supply a transparent PNG with both clear and visible pixels, at least 544px on the long edge. Aim for 1088×1088 artwork and a tightly framed 1088×1328 portrait or larger. The renderer keeps the complete original and scales it uniformly. A solo portrait fits x = 672–1216, y = 56–720. With both layers, the illustration fits a 320px square at (672, 64) and the portrait fits x = 824–1264, y = 176–720. The portrait always sits at the bottom, drawn last. Keep only the torso in the duration area.

With the supplied files in a private sibling directory, replace the example paths as needed. Omit `--art` to use only the portrait or `--portrait` to use only the artwork.

```sh
pnpm media thumbnail --lines 'Таймер|врёт?' --art ../episode/timer.png --portrait ../episode/portrait.png --out ../episode/timeout-thumbnail-v2.png
```

## Horizontal video

Use an optional full-frame opener with a short series label and up to three lines of sentence-case type. Return to the recorded screen and camera for the explanation. Keep the horizontal excerpt clear of vertical captions.

```sh
pnpm media opener --lines 'Как работает|setTimeout' --art timer --label Node.js --out "$d/timeout-opener.png"
```

For a chapter beside the screen, check `pnpm exec youtube-brand --help` for `chapter`. [The chapter kit in #638](https://github.com/startodel/startodel/pull/638) owns the [720p and 1080p placements, ready rails and review command](https://github.com/startodel/startodel/blob/0e24ad1d810bcbad8d83691fa36b754551346e4e/docs/design/YOUTUBE.md#horizontal-excerpts). Use that revision if the command is absent. Check the recording against its camera rectangle before placing the transparent PNG at (0, 0).

```sh
pnpm exec youtube-brand chapter --layout 1920x1080 --label Глава --ordinal 2 --title 'Почему таймер ждёт' --still "$d/timeout-chapter-02.png"
```

## Shorts and end cards

Prioritise retention in the first second. Start on movement and the spoken hook, for example a running timer and the question `Почему таймер ждёт?`. Avoid any static opening card or pause for the cover. Watch the first second muted and with audio before spending time on the thumbnail.

Use the [vertical crop](YOUTUBE.md#vertical-video) and [word timing rules](YOUTUBE.md#animated-captions). Camera above the screen, split at y = 808. Keep the caption group centred at y = 690, up to 900px wide. Correct the timed transcript against the edited audio. The [3.5s end card](YOUTUBE.md#end-card) keeps 112px left, 128px right, 168px top and 268px bottom clear.

For a prepared vertical body and word timings in a private episode folder, use one [approved CTA](YOUTUBE.md#copy). The `boosty` preset names Инсайдер and suits development streams only. Use the custom card below for a full Lesson stream.

```sh
cut=../episode
pnpm exec youtube-brand captions --words "$cut/words.json" --input "$cut/body.mp4" --out "$cut/captioned.mp4"
pnpm exec youtube-brand endcard --preset node --out "$cut/card.mp4"
pnpm exec youtube-brand append --body "$cut/captioned.mp4" --card "$cut/card.mp4" --out "$cut/timeout-short.mp4"
pnpm exec youtube-brand endcard --line1 'Запись урока' --line2 'Уровень Поддержка' --sub boosty.to/hmbanan666 --tag @kosarev_space --still "$cut/lesson-card.png"
```

Review the still, then replace `--still` and its path with `--out "$cut/lesson-card.mp4"` to encode that card. Point `append` at the chosen MP4. Follow the [final video checks](YOUTUBE.md#final-video-checks) on the joined file.

### Shorts thumbnail

<a href="../../packages/youtube-brand/assets/boards/timer-short-thumbnail.png"><img alt="9:16 illustration variant · Таймер врёт?" width="360" src="../../packages/youtube-brand/assets/boards/timer-short-thumbnail-360.png"></a>

The 9:16 cover is a separate still. Use a two to four word hook across at most two lines. Choose one large [unchanged portrait](#private-layers) with a single copper disc behind it, or one illustration for the public example. Aim for a transparent 2016×2400 portrait or larger. At 2160×3840 the logo starts at (192, 256), the hook stays within x = 192–1904 and y = 528–1360, and the full portrait fits 2016×2400 at (72, 1440), bottom aligned. Check the face and hook at 360×640.

```sh
pnpm media short-thumbnail --lines 'Таймер|врёт?' --art timer --out "$d/timer-short-thumbnail.png"
pnpm media short-thumbnail --lines 'Таймер|врёт?' --portrait ../episode/portrait.png --out ../episode/timer-short-thumbnail.png
```

[YouTube desktop help](https://support.google.com/youtube/answer/72431?co=GENIE.Platform%3DDesktop&hl=en) describes a 9:16 custom thumbnail. Before using it, confirm that the actual channel offers **Upload file** under **Content → Shorts → Thumbnail** for the intended Short. If unavailable, [select a frame from the moving clip in the YouTube mobile app](https://support.google.com/youtube/answer/10343433?hl=en). Record the frame time in the handoff. Do not edit an existing Short to test availability.

## Boosty posts

Choose the source first. A cover label does not set permissions. Verify the audience in Boosty and the link against the source before handoff. **No Shorts on Boosty.**

| Source                  | Audience and timing                                                                                                         | Suggested post body                                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Horizontal excerpt      | Everyone, including free subscribers, only after the video is public on YouTube. Hold a private, unlisted or scheduled cut. | Почему таймер опоздал? Показываю, что выполнится раньше при задержке 0 мс. Смотреть фрагмент → [public video link] |
| Full Lesson stream      | Поддержка                                                                                                                   | Когда нужен Worker? На уроке сравниваем время вычисления и передачи данных. Запись урока → [full stream link]      |
| Full development stream | Инсайдер                                                                                                                    | Что тормозит редактор? Замеряем задержку перед запуском кода. Запись разработки → [full stream link]               |

Replace each bracketed link and adapt the claim to the recording. Keep the full recording link inside the gated post. Save the title, final copy and intended access in `<slug>-post.md` alongside the cover.

```sh
pnpm media public-video --lines 'Почему таймер|опоздал?' --art timer --out "$d/timeout-video.png"
pnpm media lesson-stream --lines 'Когда нужен|Worker?' --art worker --out "$d/worker-lesson.png"
pnpm media dev-stream --lines 'Что тормозит|редактор?' --art worker --out "$d/editor-dev.png"
```

## OBS

Use the [layout](../../packages/youtube-brand/assets/overlays/layout.html) as a 1920×1080 Browser Source below the live sources. Place the screen at (24, 24), 1416×860, the camera at (1460, 24), 436×320 and chat at (1460, 364), 436×520. Reserve the bottom row for the current Topic, Track and GitHub.

Use the [lower third](../../packages/youtube-brand/assets/overlays/lower-third.html) above a separate full-screen scene. It covers the bottom 150px. The full light logo is inline. Keep the original directory structure for the local fonts. For a custom lesson, serve just the assets locally and set the Browser Source URL to `http://127.0.0.1:8765/overlays/lower-third.html?lesson=Event%20loop`. The dark product capture at `/overlay` follows [ADR 0022](../adr/0022-stream-overlay-layout.md).

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory packages/youtube-brand/assets
```

## Review and handoff

Run the [local example](../../packages/youtube-brand/examples/media.mjs) with Chromium installed. It renders a neutral camera and code frame with the actual caption at 0.7s, the Node.js end card and both OBS files, including the lesson query. Compare `short`, `endcard`, `layout` and `lower-third` in `.screenshots/media/` with their 360px counterparts. Use `ffmpeg` and `ffprobe` for MP4s.

```sh
node packages/youtube-brand/examples/media.mjs
pnpm exec vp test run packages/youtube-brand
```

- **Native** · Check the complete logo against the product SVG, original layers against the source and the screen crop against the recording. Check accents, descenders, edges and alpha. Inspect the OBS bar over real footage.
- **360px** · Read the hook once at actual size. Recognise the subject, see the whole face and read the access label without zooming. Keep controls clear. Shorten text or change the artwork if the eye has to search. OBS operator labels can be small, so keep essential viewer copy in the video itself.
- **Handoff** · Include source timecodes, title, thumbnail, finished cut, matched post if eligible, and both proof sizes. Record anything still unverified. Keep private media private. Rendering does not authorise publishing or privacy changes.
