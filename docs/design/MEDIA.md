# Startodel media kit

Start with the [recording and transcript](#from-stream-to-cuts). Choose a format, check the cut and prepare a [release plan](#schedule-and-handoff). Use the same [product brand](CONCEPT.md#motion-and-brand) across the thumbnail, video and post.

| Deliverable       | Start here                                      | Hand off                                                            |
| ----------------- | ----------------------------------------------- | ------------------------------------------------------------------- |
| YouTube thumbnail | [Hook and artwork](#thumbnails)                 | 1280×720 PNG and short video title                                  |
| Shorts thumbnail  | [Vertical cover](#shorts-thumbnail)             | Separate 2160×3840 PNG or a frame from the cut                      |
| Horizontal video  | [Opening frame and chapters](#horizontal-video) | 16:9 screen and camera cut with chapters, optional opener           |
| Short             | [Vertical cut](#shorts-and-end-cards)           | 1080×1920 MP4 with the existing animated captions and one end card  |
| Boosty            | [Post templates and audiences](#boosty-posts)   | 1280×720 cover, copy, link and access level                         |
| OBS               | [Browser sources](#obs)                         | Content on the left, Startodel widget above the camera on the right |

**Before any YouTube thumbnail upload or replacement, [show Nick the options and wait for his choice](#thumbnail-approval).** This applies to both horizontal videos and Shorts.

These are 360px renders. Select one to open its native PNG.

<p>
  <a href="../../packages/youtube-brand/assets/boards/timeout-thumbnail.png"><img alt="Thumbnail · Таймер врёт?" width="360" src="../../packages/youtube-brand/assets/boards/timeout-thumbnail-360.png"></a>
  <a href="../../packages/youtube-brand/assets/boards/timeout-opener.png"><img alt="Opener · Как работает setTimeout" width="360" src="../../packages/youtube-brand/assets/boards/timeout-opener-360.png"></a>
  <a href="../../packages/youtube-brand/assets/boards/worker-lesson.png"><img alt="Lesson stream · Когда нужен Worker?" width="360" src="../../packages/youtube-brand/assets/boards/worker-lesson-360.png"></a>
</p>

## From stream to cuts

1. **Source** · Start with an authorised local recording or an authorised download of the stream. Keep the original, transcript and working cuts together in a private episode directory outside Git. Note the source URL, language, duration, resolution, frame rate and audio tracks. Check frames at the start, middle and end against the [scene map](#obs). Record any layout changes.
2. **Transcript** · Use YouTube’s Russian automatic transcript with timestamps if it tracks the recording well. Spot-check the voice against technical terms, code, names, numbers and transitions. Correct only what needs correction. Transcribe missing or unreliable passages from the authorised audio. For captions, align the selected words to the finished cut and reset times to its first frame. Never guess word times from paragraph timestamps.
3. **Horizontal cuts** · Look for two distinct, useful explanations. One might demonstrate what Startodel does today, another might work through a Node.js Lesson and explain the result. Each needs its own question, demonstration and conclusion. Keep enough context to follow it without the stream. Deliver fewer if a second idea would repeat the first or lack a payoff. Leave subtitles off the picture.
4. **Shorts** · Select only moments that work alone in about 25–45 seconds including the end card. Start with the question or surprising result, show the evidence and finish the thought. Skip context-dependent fragments and near duplicates. The material determines how many to cut.
5. **Edit list** · For each candidate record source in/out times, the opening line, what must stay visible, the payoff and intended destination. Check these against playback. Cut on natural speech boundaries. Remove dead air and private material. Keep a mapping from source times to edited times for every join. Save it in `<slug>-cuts.md` beside the private source.

```sh
cut=../episode
ffprobe -v error -show_entries format=duration:stream=index,codec_type,width,height,avg_frame_rate,sample_rate,channels,start_time,duration -of json "$cut/source.mp4"
```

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

Write a short, accurate title that names the topic. The hook should add a question or consequence the video resolves. Give each horizontal video a distinct visual concept. A stalled stopwatch can suggest delay, a chip carrying a message can suggest the cost of moving work. Treat the supplied layouts as starting points. Avoid reusing the same composition across releases.

Choose a pose whose gaze or gesture connects with the subject. For example, a glance towards a stalled stopwatch can direct the viewer to the hand. Plan the hook, subject, face and logo as one composition. Make two or three generator attempts for the supporting scene alone. Describe the intended interaction and leave space for the pose. Vary the idea, framing or scale. Keep the original photo and logo out of the generator.

Finish each variant locally. The CLI accepts transparent layers on its flat board. For a custom scene, use an editor to place the unchanged portrait and the [exact light SVG](../../apps/web/public/brand/logo.svg). Align the logo with a meaningful element, such as the label area of the illustrated object. Keep it complete and legible. Reject a floating corner logo, an invented mark or a photo and graphic that look unrelated before showing anything to Nick.

| Video title                   | Thumbnail hook  | Short title     |
| ----------------------------- | --------------- | --------------- |
| Почему setTimeout опаздывает? | Таймер врёт?    | Ноль мс. Сразу? |
| Когда Worker ускоряет код?    | Worker быстрее? | Цена Worker     |

```sh
pnpm media thumbnail --lines 'Таймер|врёт?' --art timer --out "$d/timeout-thumbnail.png"
pnpm media thumbnail --lines 'Worker|быстрее?' --art worker --out "$d/worker-thumbnail.png"
```

Use `|` for an intentional line break. Keep one or two lines, with the last in copper. Leave identifiers intact. The renderer measures the bundled type and rejects lines that would need less than 72px (about 20px at 360px).

**Template coordinates** in 1280×720 pixels, from the top left. The sample logo starts at (64, 56) at 56px high. Text occupies x = 64–648. A single illustration fits a 544px square at (672, 80). Keep the bottom-right 256×96 clear of meaningful detail for the player duration. The opener scales this layout by 1.5.

### Thumbnail approval

1. **Present a choice privately.** For each video, show Nick distinct, finished options labelled A, B and so on. Usually offer two or three for a horizontal video. Include the full image and a 360px proof of each. For Shorts, show simple vertical variants or candidate frames with timestamps. Recommend one and briefly explain why it reads best on a phone.
2. **Stop and wait.** Nick must explicitly select or approve the exact thumbnail for that video before anyone uploads or replaces it in YouTube Studio, or sets a Shorts frame in the mobile app. Draft files, silence and approval of the video itself do not count. If the design changes, show the revised options again.
3. **Use only the approved version.** Record the video, choice and filename or frame time in the handoff. Follow the [release authorisation](#schedule-and-handoff) separately. Leave scheduled and published thumbnails untouched unless Nick explicitly requests the replacement and approves the new choice.

### Private layers

Keep original portraits, intermediate files, composites and proofs **outside this public MIT repository**, including its ignored directories. The CLI checks real paths for custom inputs and their output directory. Never include these images in issues, PRs or fixtures.

Only move and uniformly scale the original portrait. If a cutout ends abruptly, place that edge flush with the frame or cover it with a natural foreground element in the editor, such as the rim of the stopwatch. Keep the original layer intact. Avoid arbitrary divider lines or bars.

1. Choose an original transparent portrait with an expression that fits the question. If the right expression is missing, request another photo. Never submit the portrait to a generator, reconstruct the person, retouch, mirror, crop, recolour or redraw it.
2. Generate any supporting graphic **separately**. For example, ask for a single mechanical stopwatch in flat ink and copper on a transparent background. Exclude text, logos, people, lighting effects and shadows. Keep the key detail on the left, clear of the portrait. Reject extra subjects. Use the original illustration alone if the two compete.
3. Supply a transparent PNG with both clear and visible pixels, at least 544px on the long edge. Aim for 1088×1088 artwork and a tightly framed 1088×1328 portrait or larger. The renderer keeps the complete original and scales it uniformly. A solo portrait fits x = 672–1216, y = 56–720. With both layers, the illustration fits a 320px square at (672, 64) and the portrait fits x = 824–1264, y = 176–720. The portrait always sits at the bottom, drawn last. Keep only the torso in the duration area.

With the supplied files in a private sibling directory, replace the example paths as needed. Omit `--art` to use only the portrait or `--portrait` to use only the artwork.

```sh
pnpm media thumbnail --lines 'Таймер|врёт?' --art ../episode/timer.png --portrait ../episode/portrait.png --out ../episode/timeout-thumbnail-v2.png
```

## Horizontal video

Lead with the point of the excerpt. Use an optional full-frame opener with a short series label and up to three lines. For the explanation retain the screen at left and webcam at bottom right. Replace only the live widget at top right with the chapter. Leave the horizontal cut free of burned-in subtitles. Preview every transition and compare the screen and camera against the source.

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

The 9:16 cover is a separate still. Use a hook of two to four words across at most two lines. Choose one large [unchanged portrait](#private-layers) with a single copper disc behind it, or one illustration for the public example. Aim for a transparent 2016×2400 portrait or larger. At 2160×3840 the logo starts at (192, 256), the hook stays within x = 192–1904 and y = 528–1360, and the full portrait fits 2016×2400 at (72, 1440), bottom aligned. Check the face and hook at 360×640.

```sh
pnpm media short-thumbnail --lines 'Таймер|врёт?' --art timer --out "$d/timer-short-thumbnail.png"
pnpm media short-thumbnail --lines 'Таймер|врёт?' --portrait ../episode/portrait.png --out ../episode/timer-short-thumbnail.png
```

[YouTube desktop help](https://support.google.com/youtube/answer/72431?co=GENIE.Platform%3DDesktop&hl=en) describes a 9:16 custom thumbnail. Confirm that the actual channel offers **Upload file** under **Content → Shorts → Thumbnail** for the intended Short. If unavailable, prepare frames from the moving clip for [mobile frame selection](https://support.google.com/youtube/answer/10343433?hl=en). Both paths require [Nick’s thumbnail approval](#thumbnail-approval) first. Do not edit an existing Short to test availability.

## Boosty posts

Choose the source first. Use the access levels below unless the channel owner has explicitly revised them. A cover label does not set permissions. Verify the audience in Boosty and the link against the source before handoff. **No Shorts on Boosty.**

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

The [alignment guide](../../packages/youtube-brand/assets/overlays/layout.html) marks three edge-to-edge slots. The right column contains the real [Startodel study widget](../adr/0022-stream-overlay-layout.md#update-live-study-widget-550) above the webcam. No chat, footer or lower third in the default scene. These are the chapter template dimensions. Confirm them on the actual recording before editing.

| Canvas    | Content at (0, 0) | Widget, then chapter | Webcam                 |
| --------- | ----------------- | -------------------- | ---------------------- |
| 1280×720  | 936×720           | 344×464 at (936, 0)  | 344×256 at (936, 464)  |
| 1920×1080 | 1404×1080         | 516×696 at (1404, 0) | 516×384 at (1404, 696) |

1. Serve the assets locally with the command below. Add `http://127.0.0.1:8765/overlays/layout.html` as a bottom Browser Source at the full canvas size. The guide labels each slot. It loads no viewer data. Add the screen capture and camera as separate sources above it. Use top-left alignment and the table coordinates. Crop the source to fit without stretching.
2. For the widget, add a separate Browser Source with `https://startodel.com/ru/overlay?demo=1` (English `/overlay?demo=1`). Set its browser viewport to **387×522**, then scale uniformly to the widget slot, **8/9** at 720p or **4/3** at 1080p. Both are 43:58. A 344×464 browser viewport clips the header. The generic 380×720 capture in ADR 0022 has different proportions.
3. Change the guide URL to `http://127.0.0.1:8765/overlays/layout.html#live` to hide all labels behind the transparent widget. Check its header, activity and lower edge above the camera. During an authorised live setup remove `?demo=1` from the **widget** URL. Confirm the live state and updates, and keep the guide server running. Never broadcast demo data as live activity.
4. For an optional lower third on a **separate full-screen scene**, use `http://127.0.0.1:8765/overlays/lower-third.html?lesson=Event%20loop` at 1920×1080. It occupies the bottom 150px and embeds the full light logo. Keep the local fonts beside the overlays.

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory packages/youtube-brand/assets
```

## Final review

Run the [local example](../../packages/youtube-brand/examples/media.mjs) with Chromium, a [local lab database](../../CONTRIBUTING.md#development-machine) and a production build. It uses the actual Lesson showcase and `/ru/overlay?demo=1` with a neutral camera. Compare `layout`, `layout-720`, the `-guide` frames, `lower-third`, `short` and `endcard` in `.screenshots/media/` with their 360px counterparts.

```sh
pnpm build
node packages/youtube-brand/examples/media.mjs
pnpm exec vp test run packages/youtube-brand
```

- **Native** · Check the complete logo against the product SVG, original layers against the source and the screen crop against the recording. Check accents, descenders, edges and alpha. Inspect the OBS bar over real footage.
- **360px** · Read the hook once at actual size. Recognise the subject, see the whole face and read the access label without zooming. Keep controls clear. Shorten text or change the artwork if the eye has to search. OBS operator labels can be small, so keep essential viewer copy in the video itself.
- **Playback** · Watch the exported file from the first frame through the last with headphones and on a phone. Check the opening motion and hook, every crop, readable code, unobstructed face, word sync, audio transitions and complete ending. Check `ffprobe` for dimensions, frame rate, audio, start times and durations. Apply the [join and loudness checks](YOUTUBE.md#final-video-checks). Fix clipping, drift or silence before handoff.

## Schedule and handoff

- **Metadata** · Prepare a short accurate title, complementary hook, description with a verified destination, relevant tags, language and audience settings, thumbnail or frame time, and a suggested pinned comment. For a horizontal clip include useful chapter times relative to the cut. Keep private recording links out of public copy.
- **Calendar** · Inspect existing scheduled and public releases in the channel’s time zone. Count existing slots first. At most **three Shorts and two horizontal videos per day**. Leave slots empty when appropriate. Prefer evenings, give the strongest piece to Saturday and use Sunday last. These are Nick’s observations about this channel. Check current performance before proposing changes.
- **Approval** · Deliver the source timecodes, final files and checks, metadata, intended visibility, proposed local times and any eligible Boosty post. Record [Nick’s thumbnail choice](#thumbnail-approval) or mark it pending and hold the thumbnail. Record unresolved issues. Preparing the kit authorises no upload, publication or visibility change. Keep existing scheduled and published videos untouched unless explicitly instructed.
- **Release** · Only with authorisation, verify the actual channel, available controls, processing state, date, time zone and visibility before and after scheduling. Once the watch page is public, verify the public link and pin the approved comment if enabled. Only then share an eligible horizontal excerpt with everyone on Boosty. If a control is missing or a release is delayed, record that and hold the dependent step.
