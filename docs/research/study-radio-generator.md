# Study radio generator: research

Status: research only. Not a product change. Nothing here should be merged into the learning shell.

## Revision after listening

The first prototype and its offline recreation of lofi-engine were rejected. The recreation is not the site. A headless Chromium session of the real app (Vite on the MIT repo, play started with the `lofi-toggle-play` event, output tapped from `AudioContext.destination`) produced 80 s of audio, mean level −24.9 dB, peak −4.1 dB, crest 20.5 dB. The envelope repeats every 1.54 s, which is one whole note at the app's 156 BPM (a 4/4 bar at 78). Power shares: 61% below 80 Hz, 17% from 80–250 Hz, 17% from 250–800 Hz, 5% from 800–2500 Hz, centroid 204 Hz. The first recreation measured centroid 316 Hz and only 29% sub, because it boosted the quiet Salamander files and did not use the engine's kick. That is why a matching centroid against the recreation proved nothing.

The real chain, confirmed again from the source while the capture ran: sampled piano through a 1000 Hz lowpass, one kick / snare / hat MP3, pink noise at −32 dB, compressor, master lowpass at 2000 Hz. Their drum files still have no license we can ship. The capture is an internal A/B file only.

### What to build

The arrangement in this list is the v2 plan. v4, below, is the current listening target.

Keep the offline seeded Worker. Realtime Tone is not required. The site's quality is the samples, the dark filter, and a simple bar-long groove, not the live scheduler. `Math.random` is still a reason to stay offline and seeded.

Two styles only. The other four can go later.

- Lo-fi hip hop: 74–86 BPM, swung eighths, kick on 1 and the last sixteenth of beat 2, snare on 2 and 4 with a ghost, closed hats, occasional open hat, extended chords with voice leading, a sparse answer, an upright bass root, sidechain duck on the kick, tape wow, 1000 Hz piano filter, 2400 Hz master filter, crackle, a short hall impulse.
- Quiet cafe jazz: about 96–112 BPM, ii–V–I and a bridge, rootless voicings, a walking bass, ride plus brush stir, a fill every 8 bars, cafe impulse, much less crackle and wow. Sections are 8 bars, so it does not repeat every 4.

`research/radio-prototype/render-v2.mjs` does that from real one-shots. Once the files are decoded, 90 s renders in about 2.6 s on this machine (about 1.7 s per 60 s). Decoding the bank the first time was about 4.5 s.

### Sample manifest

`research/radio-prototype/samples.manifest.json` pins URL, byte size, SHA-256, license, and credit. Source audio for that list is 25,030,176 bytes (23.9 MiB). Salamander velocity 1 (A, C, D#, F#, octaves 1–6) is another 4,172,758 bytes.

| Set                                                               | License   | Credit                                                                                                            |
| ----------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------- |
| Gogodze Phu Vol II kick mic, snare mic, front-mic hats, edge, rim | CC0-1.0   | Karoryfer Samples. The front mic of the kick is not the sub; the kick-mic take is.                                |
| Swirly Drums stir, flutter, dig, ride                             | CC0-1.0   | Karoryfer Samples                                                                                                 |
| Sneakybass plucks at C2 D2 E2 G2 A2 and the octave above          | CC0-1.0   | Karoryfer Samples                                                                                                 |
| Kajahdus `KONSA_CAFE_1` and `KONSA_HALL_3`                        | CC0-1.0   | lehtoroni                                                                                                         |
| Freesound 371583 HQ preview MP3                                   | CC0-1.0   | OwlStorm / Ashe Kirk. The 32-bit WAV needs a Freesound login; this is their preview encode of that CC0 recording. |
| Salamander Grand Piano V3 velocity 1                              | CC BY 3.0 | Alexander Holm. Commercial use needs that credit in the player.                                                   |

No NC, ND, Pixabay, or unknown files are in the bank. lofi-engine's own drum MP3s stay out.

### Listening files

Loudnorm aimed at −16 LUFS, in `/opt/cursor/artifacts/radio-v2/`:

- `reference-real-lofi-engine.mp3` — 80 s of the running app
- `lofi-v2-a.mp3` seed 307 at 74 BPM, `lofi-v2-b.mp3` seed 1847 at 80 BPM, 90 s
- `jazz-v2-a.mp3` seed 411 at 102 BPM, `jazz-v2-b.mp3` seed 883 at 96 BPM, 90 s

A 12 s probe of the lo-fi renderer, before loudnorm, sat at centroid 225 Hz, 49% sub, 33% in 250–800 Hz, crest 19.9 dB. That is the same neighbourhood as the capture (204 Hz, 61% sub, crest 20.5 dB), not the old recreation. The jazz probe is brighter on purpose (centroid 414 Hz) because the ride and the piano are not lowpassed like a beat tape.

I have not heard these. The capture is the real site. The new pieces use the right kind of recordings and a longer form than a 4-bar loop. They can still be wrong in the pocket, the brush balance, or the bass level. That is what the mp3s are for.

### Architecture

Stay with ADR 0059's Worker, seed, and 24 kHz playback buffers. Do not move to Tone.js. Fetch one CC0/CC-BY one-shot bank when Play is pressed. Credit Alexander Holm if Salamander ships. A production pack should trim the long upright notes; they are most of the 24 MiB. Render cost of this script is small next to a two-minute piece.

The sections below are the first pass. They explain the engine and why the sine radio and PR 441 are weak. Do not use the first prototype's spectral table as a target. The capture above is the target.

## v4

v3 turned the beat down and the jazz piano into short fragments. v4 puts the beat back in front and keeps a trio playing. It is still study music: the same cell all the way through, no fills, no crashes, no filter dip, no solo.

Lo-fi takes the engine's bar from `PlayButton.svelte` and `Chord.ts` (MIT). Tempo is 156, so the bar is 1.538 s. Swing is the Tone 14.9.17 rule at amount 1: quarter-grid hits stay put, and an off-quarter eighth slips by up to a third of a beat. The kick cell is the engine's 16-step pattern: downbeat, the swung and of 4 on the first bar, downbeat of the second bar. Snare is on beat 3 of every bar. Hats are on every quarter and stay quiet. Chords are the engine's seven-chord Markov, four notes, held for the bar. The engine has no bass part, so this mix does not add one. The low end is the kick: kick-mic sub plus a quieter front-mic punch, both CC0, then a tanh drive on the drum bus and a 5.5 dB sidechain on the piano. Drum timing humanize is ±12 ms. The engine uses ±20 ms.

Three things are not copied, because they fight studying. The engine drops the kick, snare, hats, or melody at random, and every 16–48 bars it closes the master filter to 300 Hz for two seconds. Those are left out, so every bar has a kick and a snare. The engine's ghost kick on beat 2 of the second bar plays about 10% of the time; here it plays every time, quieter, and that bar also gets a kick on beat 4. Without that, a one-second window in the hole sat about 8 dB under the cluster of the and-of-4 kick and the next downbeat. The melody is a four-note cell in a small range, repeated, well under the chord. The engine walks a new scale tone on many eighths. Voicings stay inside a tenth.

Jazz is a medium walk at 104 or 108 BPM. Comping is a Charleston plus the and of 4, every bar, and the notes are held so the longest silence in the piano is 0.18 s. The bass walks on every beat (longest gap 0.02 s). The ride is the full spang-a-lang at a moderate level, brushes on 2 and 4, a soft kick on 1 and 3. The head is four chord tones inside the comping register, on beats 1 and 3, quieter than the chord. No fills.

v3's image fix stays: no wow, low end under 150 Hz mono, impulse trimmed to 50 ms and high-passed, wet 0.06 (lo-fi) and 0.075 (jazz). Lo-fi piano lowpass is 2.6 kHz and the master is 5 kHz with a −2 dB shelf at 4.2 kHz. Jazz piano stays clear (6.8 kHz) and the master shelf is −1.5 dB.

90 s mp3s, loudnorm −14 LUFS, are in `research/radio-prototype/renders-v4/`. Stem RMS is before the reverb send.

| Piece             | BPM | Piano |  Bass |   Kit | Cymbal | Correlation | Side/mid | Kick/keys |         Envelope |
| ----------------- | --: | ----: | ----: | ----: | -----: | ----------: | -------: | --------: | ---------------: |
| reference capture | 156 |       |       |       |        |       0.781 |    0.128 |   +6.3 dB | 0.432 at 1.544 s |
| lofi 307          | 156 | −23.5 |  none | −14.4 |  −49.9 |       0.854 |    0.079 |   +5.1 dB | 0.370 at 1.544 s |
| lofi 1847         | 156 | −23.2 |  none | −14.5 |  −49.9 |       0.853 |    0.079 |   +5.3 dB | 0.372 at 1.544 s |
| jazz 411          | 104 | −24.9 | −25.9 | −34.1 |  −36.8 |       0.737 |    0.152 |           | 0.599 at 2.310 s |
| jazz 883          | 108 | −24.5 | −25.3 | −33.9 |  −36.7 |       0.822 |    0.107 |           | 0.702 at 2.218 s |

Kick/keys is the power from 20–120 Hz divided by the power from 250–2000 Hz, on the mixed file, so the capture and the new pieces use the same number. The capture has no stems. Integrated loudness of the four mp3s is −14.3 to −14.4 LUFS. Loudness range is 0.5–0.7 LU for lo-fi and 1.8 LU for jazz. Across 58 lo-fi bars, none is missing a kick or a snare, and the piano never goes quiet for more than 0.06 s. Across the jazz bars, none is missing a comp or a bass note.

Decoded samples, then about 2.9 s to render 90 s. The Worker budget is unchanged: 24 kHz stereo, and a master lowpass at 5–8 kHz still fits the 12 kHz Nyquist.

## First pass

Listening files from the first pass were loudness-matched the same way. The table in section 2 is the raw render, before that pass.

## 1. What lofi-engine does

The page at <https://lofi-engine.vercel.app/> is the web build of <https://github.com/meel-hd/lofi-engine> (default branch `master`, MIT for the code, Svelte + Vite + Tauri). `package.json` depends on `tone` `^14.9.17`. The published `build/Tone.js` for 14.9.17 is 350,479 bytes, 80,273 bytes gzipped. The npm tarball's unpacked size is about 5.3 MB. Tone.js itself is MIT (Yotam Mann).

It is a realtime Web Audio graph, not an offline render and not a loop player for the music. `src/lib/PlayButton.svelte` builds the graph and starts `Tone.Transport` on play. There is no seed. Decisions use `Math.random()`.

### Arrangement

Transport tempo is fixed at 156 BPM with `swing = 1` (`PlayButton.svelte` lines 50–51). Tone.js 14.9.17's transport delays events that are not on a quarter-note boundary by up to one third of a quarter note (`sin` of the position inside the quarter, times `swing`). With `swing` at 1 that is a hard shuffle of the off-eighths. `humanize = true` (lines 158–162) offsets each event by ±0.02 s in that Tone build.

Felt tempo is half of 156. A half note at 156 BPM is a quarter note at 78 BPM, and the snare pattern `["", "C4"]` at `"2n"` (lines 131–144) lands on beats 2 and 4 of that 78 BPM bar. Hats are eight `"C4"` steps at `"4n"` (straight eighths at 78). The kick, at `"8n"`, is `["C4", "", "", "", "", "", "", "C4", "C4", "", ".", "", "", "", "", ""]` (lines 115–128): a downbeat, the last sixteenth of beat 2, beat 3, and a 10% ghost. Hits are skipped at random (kick 10%, snare and hat 20%).

Chords change every whole note (`"1n"`, about 1.54 s). `ChordProgression.generate(8)` walks a Markov chain over I, ii, iii, IV, V, vi, vii (`src/lib/engine/Chords/Chords.ts`, `ChordProgression.ts`). Each chord is a four-note voicing taken from a 7th/9th/13th interval list, shuffled, then forced upward (`Chord.ts` `generateVoicing`). The root is `key + "3"`. The melody is an eighth-note random walk on a two-octave scale around octave 5, with interval weights `[0.10, 0.30, 0.20, 0.15, 0.15, 0.025, 0.025, 0.05]` (`IntervalWeights.ts`). Density starts at 0.33 and is re-rolled. There is no bass instrument.

Every 16–48 bars `autoDJTransition` picks a new key and progression and sweeps the master lowpass to 300 Hz and back to 1200 Hz (`PlayButton.svelte` around the `lpf.frequency.linearRampTo` calls). After the first sweep the master lowpass does not return to its initial 2000 Hz.

### Timbre and mix

| Stage  | What the code does                                                                          | File                            |
| ------ | ------------------------------------------------------------------------------------------- | ------------------------------- |
| Piano  | `Tone.Sampler` of minor-third one-shots, then a 1000 Hz lowpass and a stereo widener at 0.5 | `src/lib/engine/Piano/Piano.ts` |
| Kick   | One MP3, −3 dB                                                                              | `src/lib/engine/Drums/Kick.ts`  |
| Snare  | One MP3, 6000 Hz lowpass, −6 dB, widener 0.3                                                | `src/lib/engine/Drums/Snare.ts` |
| Hat    | One MP3, 2400 Hz lowpass, −9 dB, widener 0.7                                                | `src/lib/engine/Drums/Hat.ts`   |
| Bed    | Pink `Tone.Noise`, lowshelf at 2000 Hz with default gain 0 (no shelf cut), −32 dB           | `src/lib/engine/Drums/Noise.ts` |
| Master | Compressor threshold −6 dB, ratio 3, attack 0.5 s, release 0.1 s, then a 2000 Hz lowpass    | `PlayButton.svelte` lines 41–47 |

`Tone.Sampler` in 14.9.17 uses attack 0 and release 0.1 s. `triggerAttackRelease(notes, "1n")` plays the start of a long piano recording for about 1.5 s and fades. There is no bitcrush, no tape-wow node, and no convolution reverb on the music. The muffled, noisy character is the 1 kHz piano filter, the 2 kHz master filter, the pink bed, and the sampled hammer and decay.

Ambience (rain, fire, jungle, city, waves) is separate looping MP3s under `public/assets/engine/effects/` and `public/assets/engine/tracks/`. The music mode does not need them. They are not part of the quality bar for the study radio.

### Where the sounds come from

`src/lib/engine/Piano/Samples.ts` maps A, C, D#, F# in octaves 1–6, velocity 1 only, to `assets/engine/PianoSamples/`. The repository also contains `v3` files; the running sampler does not load them.

Those files are not byte-identical to a known pack. `A4v1.mp3` in the engine is 212,367 bytes, encoder tag `Lavf58.45.100` / `Lavc58.91`, SHA-256 `cea6157764b2df67cdf2bdf5032701f4d4df47692608b1972872758bb85a2875`. The same note from `@audio-samples/piano-mp3-velocity1@1.0.5` is 159,437 bytes, LAME 3.99.5, SHA-256 `963d8d66efe7ed568de58e31aabb546f2da5b1f052faaab9a00c23296765c449`. Decoded to mono 22,050 Hz, the two waveforms match at lag 0 with correlation 0.99998 and the same duration (13.20 s). `C4v3.mp3` matches `@audio-samples/piano-mp3-velocity3@1.0.5` at correlation 0.99996. That package documents the source as Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0, from <https://archive.org/details/SalamanderGrandPianoV3>, license text at <https://github.com/sfzinstruments/SalamanderGrandPiano/blob/master/LICENSE>. CC BY 3.0 allows commercial use with attribution. The engine's MIT license does not cover the recordings. `src/lib/components/InfoBox/Credits.svelte` credits the maintainer, a background artist, and contributors. It does not credit Alexander Holm or any sample source.

The drum one-shots (`kick.mp3` 3,387 bytes, `hat.mp3` 4,641 bytes, `snare.mp3` 192,723 bytes) carry the same Lavf 58.45 tag and no embedded credit. Duration of the kick is 0.18 s, 44.1 kHz stereo. No license was found. Treat them as unusable.

`public/assets/engine/tracks/night-ambience-17064.mp3` matches the Pixabay page <https://pixabay.com/sound-effects/nature-night-ambience-17064/> (published 2 March 2022). Pixabay's current terms put content published after 9 January 2019 under the Pixabay Content License, not CC0, and forbid distributing the file on a standalone basis (<https://pixabay.com/service/terms/>). The other track names (`city-ambience-9272.mp3`, `office-ambience-6322.mp3`, `old-server-turning-on-and-off-24540.mp3`, `small-waves-onto-the-sand-143040.mp3`, `urban-seagulls-30068.mp3`, `underwater-white-noise-46423.mp3`, `train-to-munich-germany.mp3`) use the same `title-id.mp3` shape. This environment received HTTP 403 from pixabay.com, so those pages were not opened one by one. `Wind-Mark_DiAngelo-1940285615.mp3` names Mark DiAngelo. SoundBible hosts a Mark DiAngelo "Wind" under CC BY 3.0 (<https://soundbible.com/1810-Wind.html>). The engine file was not hash-matched to that download, so its license stays unknown. None of these beds are usable until a file-level license is pinned.

## 2. Why the Startodel radio sounds weak

Main at `4de9a9a`. The exporter is `scripts/radio-wav.mjs` (the task text says `radio-wav.ts`). Six styles, seed 307, 60 s. Raw integrated loudness is already near −17 LUFS because `render` normalizes RMS. The failure is spectrum and repetition, not loudness.

| Render                   | Centroid |   Crest | Sub 20–80 | Bass 80–250 | Low-mid 250–800 | Mid 800–2500 |  LUFS |    LRA |
| ------------------------ | -------: | ------: | --------: | ----------: | --------------: | -----------: | ----: | -----: |
| main pocket (Soft beats) |   198 Hz | 16.3 dB |      0.33 |        0.39 |            0.27 |        0.007 | −17.2 | 4.0 LU |
| main cafe (Quiet jazz)   |   196 Hz | 16.5 dB |      0.27 |        0.42 |            0.31 |         0.01 | −17.3 |        |
| main house               |   204 Hz | 15.4 dB |      0.29 |        0.38 |            0.32 |         0.01 | −19.5 | 1.8 LU |
| main downtempo           |   151 Hz | 16.6 dB |      0.30 |        0.51 |            0.19 |         0.00 | −18.2 |        |
| #441 cafe                |   199 Hz | 17.8 dB |      0.51 |        0.37 |            0.10 |         0.02 | −17.6 | 5.5 LU |
| #441 downtempo           |   189 Hz | 10.2 dB |      0.16 |        0.59 |            0.25 |         0.01 | −17.8 |        |
| reference recreation     |   316 Hz | 18.0 dB |      0.29 |        0.11 |            0.53 |         0.04 | −17.8 | 2.4 LU |
| prototype seed 307       |   313 Hz | 19.7 dB |      0.11 |        0.33 |            0.46 |         0.04 | −18.7 | 2.3 LU |
| prototype seed 1847      |   324 Hz | 18.7 dB |      0.11 |        0.30 |            0.50 |         0.04 |       |        |

Band figures are a share of power. #441 pocket, daylight, ambient, and house are byte-identical to main (SHA-256). Only cafe and downtempo changed. Air above 6 kHz is negligible in every row, including the reference, because both engines lowpass.

The reference recreation puts half its power in 250–800 Hz. That is the piano. Main puts about a third there and almost nothing from 800 Hz up. #441 cafe moves the wrong way: low-mid falls from 0.31 to 0.10 and sub rises to 0.51. The sampled upright is present as low thumps; the band where a piano sounds like a piano is gone.

Causes, on main:

- Every melodic voice is a short sum of sines, or noise for the hat and snare. `oscillator` in `apps/web/app/radio/music.ts` (from line 346) has no hammer, no inharmonic decay, and no body resonance. A 1000 Hz lowpass on these waveforms cannot grow piano partials that were never generated. The spectrogram of main pocket is stacked horizontal lines under about 400 Hz.
- One waveform is reused for every event of a voice and MIDI note (`voices.get` at line 423). Attacks are phase-locked copies.
- The "room" is two single taps, 31 ms and 47 ms, or 140 ms and 210 ms for soft notes (lines 448–468).
- The master is a one-pole DC block, `tanh`, and an RMS target of about 0.11 (lines 501–515). There is no lowpass in the lo-fi sense, no noise bed, no compressor, no wow.
- Hats are filtered noise on every eighth (`music.ts` lines 292–296), with strengths 0.035 and 0.047 after a 0.708 trim. They read as ticks, not a kit.
- Output rate is 24 kHz (`apps/web/app/radio/spec.ts` line 4). That caps the top end. It is not the main fault: the missing energy is already gone below 800 Hz.
- The lead is gated to even bars and stays very quiet (`strength` around 0.043 in `arrangement`). The piece is a bass plus a chord pad.

#441 (`21d1e32`, draft PR 441) does use real CC0 recordings for Quiet jazz: Karoryfer Osiris piano, Sneakybass, and Swirly brushes, documented in `apps/web/app/radio/assets/README.md` on that branch. The runtime bank is 16 kHz (`quiet-jazz-v1.json` `sampleRate`). The 14 piano clips are 0.98–1.04 s. `addSample` (`quiet-jazz.ts` lines 232–236) linearly interpolates that 16 kHz buffer up to 24 kHz. A one-second, 8 kHz-bandlimited clip has no room to bloom the way a 13 s Salamander note does when Tone plays its first 1.5 s. The upright pizzicato then owns the sub. Downtempo on that branch is still sines (`downtempo.ts`), and `voice-mix.ts` `finish` is still DC block plus `tanh`. Crest falls to 10.2 dB: a steady pad, more periodic (envelope correlation 0.64 at 0.45 s) than main downtempo.

Soft House on main is the same family of sines (`apps/web/app/radio/soft-house.ts` `oscillator` from line 234). Its LRA of 1.8 LU is a loop that barely breathes.

## 3. Options

Only CC0, or a license that allows a public commercial product (MIT, CC BY with attribution). NC, ND, and unknown are out.

|                                          | Quality                                                                                                                                                                                                                                                                                          | Size                                                                                                             | CPU                                                                                    | Seed                                          | License                                                                                                                                       | Effort                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| a. Better offline synthesis              | Limited. FM and a noise-burst kit can add click and mud. They do not add a hammer and a soundboard. KoalaFi, lofi-studio, and LoFiComposer are MIT and already this approach (Tone.js, no samples).                                                                                              | No asset fetch.                                                                                                  | Similar to today (main pocket renders 60 s in about 0.7 s here).                       | Kept.                                         | Clean.                                                                                                                                        | Medium, and the ceiling is audible.  |
| b. CC0 one-shots, generative arrangement | This is what reached the reference spectrum in the prototype, once the notes are long enough and the filter leaves 250–800 Hz. #441 is this option with the notes cut to 1 s at 16 kHz and aimed at a brush trio.                                                                                | A useful bank is a few MB, fetched with the worker. #441's pack is 803,200 bytes and too small in the wrong way. | Sample playback of 60 s was about 1.7 s here at 44.1 kHz. Same order as today's synth. | Kept, if the renderer stays offline.          | Karoryfer Osiris, Sneakybass, and Swirly are CC0 at the pins in PR 441. Salamander is CC BY 3.0, usable if the player credits Alexander Holm. | The next few PRs.                    |
| c. Tone.js realtime                      | The engine proves the sound. Tone's scheduler is `Math.random()`, `humanize`, and a live clock. That fights ADR 0059's seeded offline buffers, the 1.2 s overlap, and the skip crossfade.                                                                                                        | About 80 KB gzip for `tone@14.9.17/build/Tone.js`, plus samples. Tree-shaking Tone is poor.                      | A live graph is light, but the app would hold the context instead of two PCM buffers.  | Lost, unless every `Math.random` is replaced. | Code is MIT. Samples are a separate question.                                                                                                 | A second player beside `station.ts`. |
| d. Other engines                         | Strudel (<https://github.com/tidalcycles/strudel>) is AGPL-3.0 (the `LICENSE` file on `main`). Linking it would pull the AGPL over the MIT app. Felucca's LOFI engine is MIT C DSP, not a browser arrangement. generative.fm was not audited file by file; do not assume its samples are usable. |                                                                                                                  |                                                                                        |                                               |                                                                                                                                               |                                      |

Unusable as shipped by lofi-engine: the drum MP3s (unknown), the Pixabay beds published after 9 January 2019 (not CC0, no standalone redistribution), and any ambience file whose hash is not pinned to a license.

## 4. Recommendation

Stay with the offline Worker and ADR 0059's queue. Change the sound source and the arrangement, not the transport.

Ship a seeded lo-fi beat for Soft beats (`pocket`): extended chords, a swung eighth-note hat, a backbeat, a sparse piano answer, pink noise, a short damped delay, a little wow, and a soft compressor. Play CC0 piano one-shots that still contain the hammer and the first two seconds of decay. Resample once into the existing 24 kHz buffers. Do not adopt Tone.js. Do not copy lofi-engine's drums or beds.

The prototype is that arrangement at 44.1 kHz with Salamander velocity-1 one-shots (CC BY 3.0, downloaded at runtime, not committed) and synthesized drums. It is evidence for the shape of the mix. The product bank should be the CC0 Karoryfer notes already vetted in PR 441, rebuilt longer and at 32 kHz, so the radio UI does not take on a CC BY credit unless someone explicitly prefers Salamander.

### What changes in ADR 0059

- Say that Study music may use CC0 one-shots. Phrases, loops, and models stay out.
- Keep the Worker, the seed, the 24 kHz stereo buffers (57.6 MB for 120 s + 180 s), the flag, and desktop-only playback.
- State a fetch budget: one same-origin bank, on the order of 2–4 MB uncompressed, loaded when the learner presses Play, not at page load.
- Name the mix: key lowpass around 1–2 kHz, a quiet noise bed, short damped delays, wow small enough to stay musical, peak under −1 dBTP before the 20% volume control.
- Keep "no server audio" and "no Tone.js".

### Budget

- Size: 24 Salamander MP3s used by the prototype are 4,172,758 bytes. A product pack of fewer, longer, 32 kHz mono trims should land under 4 MB before gzip. The persistent playback buffers stay 57.6 MB.
- CPU: on this machine, 60 s of the prototype rendered in about 1.7 s after the samples were decoded. A 180 s piece is a few seconds of Worker time, which fits "one piece ahead" of a two-minute buffer. ADR 0059 still requires a check on a modest laptop before the flag is considered for anything beyond desktop.

### Tickets

Each one is a single PR against the learning radio, behind the existing flag.

1. **Rebuild the CC0 bank.** Piano anchors at 32 kHz with at least 2.0 s of decay, one honest resample into 24 kHz, provenance and checksums as PR 441 already does. Acceptance: a 60 s Quiet jazz render whose 250–800 Hz power share is at least twice #441's 0.10, and no runtime fetch of a third-party host.
2. **Soft-beats arranger.** Seeded 74–88 BPM, extended chords, swung hats, backbeat, sparse answer, a bar of space. Acceptance: two seeds produce different WAV hashes, replay is deterministic, and the 250–800 Hz share on a 60 s render sits between 0.40 and 0.60 (the reference recreation measured 0.53).
3. **Master chain in the Worker.** Key lowpass, pink noise, short damped delays, mild wow, soft clip. Acceptance: unity-gain integrated loudness near the prototype's −18.7 LUFS, true peak below −1 dBTP, and the 250–800 Hz band still the largest share. The 20% volume control stays where it is.
4. **Drums with a pinned license.** CC0 one-shots, or the synthesized kit if a listening pass prefers it. Acceptance: every file is CC0 or CC BY with the credit string shown in the player; unknown files are rejected; existing radio tests still pass.
5. **A numeric guard.** Extend `apps/web/test/radio.test.ts` with centroid and band shares. Acceptance: main pocket (centroid about 198 Hz, mid-band share about 0.007) fails; the new pocket passes.
6. **Amend ADR 0059** to the decision above. Acceptance: the ADR, the bank README, and the Worker agree on rate, size, and when the bank is fetched.

## Prototype

`research/radio-prototype/render.mjs`

```
node research/radio-prototype/render.mjs prototype 307 out.wav
node research/radio-prototype/render.mjs prototype 1847 out.wav
node research/radio-prototype/render.mjs reference 1 out.wav
```

`prototype` downloads Salamander velocity 1 from `@audio-samples/piano-mp3-velocity1@1.0.5` into the OS temp directory and synthesizes kick, snare, and hat. `reference` is a seeded offline recreation of the engine's scheduler and filters, using those piano notes plus the engine's drum MP3s. It replaces `Math.random` with the radio's `rng`, and `Array.sort` shuffling with Fisher–Yates, so it is one reproducible draw, not a capture of the live site. The drum files are reference-only.

Seeds 307 and 1847 render at 74 and 80 BPM. Their WAV SHA-256 values differ (`1635a0eb…` and `1e3df464…`).

### How close it gets

On the measurements that separate main from the engine, the prototype lands on the engine: centroid 313 Hz against 316 Hz, low-mid share 0.46 against 0.53, mid share 0.04 against 0.04, crest 19.7 dB against 18.0 dB, loudness range 2.3 LU against 2.4 LU. Main pocket sits at 198 Hz and 0.27 low-mid. #441 cafe sits at 199 Hz and 0.10 low-mid.

That is a spectral match to a recreation, helped by using the same piano family the engine uses. It is not a listening sign-off. The synthesized kick has less sub than their drum sample (0.11 against 0.29). The hats are noise, not their hat recording. The reference itself is not the Vercel page: the live app is unseeded, and this environment did not record it. The spectrograms show the same split the table does. Main pocket is discrete harmonic lines. The prototype and the reference are both a warm band under about 2 kHz with a vertical hit on each beat.

Listen to the mp3s before treating ticket 2 as done. If the prototype still sounds small, the next lever is the drum sample, not another sine oscillator.

## Artifacts

Under `/opt/cursor/artifacts/radio/`, loudness-matched:

- `current-cafe.mp3`, `current-pocket.mp3`, `current-house.mp3` (main, seed 307, 60 s)
- `pr441-cafe.mp3`, `pr441-downtempo.mp3` (PR 441, same seed)
- `prototype-lofi-1.mp3` (seed 307), `prototype-lofi-2.mp3` (seed 1847)
- `reference-lofi-engine.mp3` (seeded recreation, not a live capture)
- spectrograms `current-pocket-spectrum.png`, `pr441-cafe-spectrum.png`, `prototype-lofi-1-spectrum.png`, `reference-lofi-engine-spectrum.png`

## Friction

1. Matching the piano took the longest detour, on the order of fifteen minutes of downloading and correlating, because lofi-engine re-encoded Salamander with FFmpeg (`Lavf58.45.100`). SHA-256 does not match the CC BY pack even though the waveform correlation is 0.99998. GitHub code search on `meel-hd/lofi-engine` returned no hits, so the engine was read through the git tree API.
2. `scripts/radio-wav.mjs` writes with `flag: "wx"` (line 35). A second render to the same path throws `EEXIST`. The prototype's first pass also requested `Fs1v1.mp3` and got HTTP 404; the pack uses `F%231v1.mp3`. The first mix was far too much kick (centroid 139 Hz, sub share 0.53) and had to be rendered again.
3. The task names `scripts/radio-wav.ts`. The file is `scripts/radio-wav.mjs`. Pixabay responded HTTP 403 from this VM, so only `night-ambience-17064` was confirmed from a search result, not by opening the page. There is no loudness or spectrum mode on the exporter, so every comparison was a separate Python pass over the WAV.
4. A `--analyze` flag on `scripts/radio-wav.mjs` that prints LUFS, centroid, and the six bands, and that overwrites the output path, would have cut the measurement loop roughly in half. A single sentence in ADR 0059 naming 250–800 Hz as the band that has to move would have made #441's 16 kHz, 1-second trims an obvious miss before another draft.
5. v4's first lo-fi pass put the kit 17 dB over the piano, then the next pass left a one-second hole about 8 dB down, because the engine's second bar has no kick between beat 2 and the next downbeat. The 1-second RMS print showed that. Stem RMS alone did not. The capture's kick-to-keys figure has to be measured on the mix (20–120 Hz over 250–2000 Hz); the capture has no stems.
