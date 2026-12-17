# 0059. Generate Study music in the browser

Status: Dropped. The study radio feature was removed from the application, including browser-generated Study music, the hosted player, and `NUXT_PUBLIC_LEARNING_RADIO`. This record is historical. It was superseded for the application player by [ADR 0061](0061-host-study-radio-audio.md) before removal.

## Context

Some learners want quiet instrumental music while reading a Lesson or moving
through a Track. Music is optional, not part of a Track, and should not follow a
learner into a new tab or account. A separate account setting, remote stream, or
server render would add persistence and infrastructure that this prototype
does not need.

## Decision

Offer Study music behind `NUXT_PUBLIC_LEARNING_RADIO=true` (off by default)
only in the signed-in desktop learning shell. A dedicated rail button
opens a compact player. The button signals audible playback with a moving
waveform (static with reduced motion). Opening either popover never starts audio.
Only opening the radio downloads the player. Guests and flag-off sessions do
not download the radio controls. Play loads a separate Worker.

Desktop eligibility requires a viewport wider than 52rem, a fine pointer and
hover support. This excludes touch-only devices in landscape without inspecting
the user agent. A tablet with a mouse may qualify. The top bar has no player.
Hiding the rail suspends playback, even during the first render. Returning to
desktop never resumes it automatically.

Play and Pause control playback; leaving the learning shell, changing accounts,
signing out or reloading stops the station. Switching routes inside the shell or
closing the player preserves playback. Only selected genres and volume are stored
in the browser, scoped to the signed-in account. Volume defaults to 20%, accepts
every integer from 0 to 100 and smooths changes at the master gain. Existing saved
percentages retain their original gain. No audio, seed or playback state persists.

Synthesize instrumental arrangements from a seed, without samples or a model.
A Web Worker renders a piece only after the learner requests audio and stays
one piece ahead. Keep the key stable, shuffle only among selected genres without
consecutive repeats, and schedule a 1.2-second overlap on the Web Audio clock,
not a tab timer. A late render fades in when ready. Next track uses the same
decoded buffer already in the queue, rescheduling it with a 350 ms crossfade.
It cannot start paused music or accumulate extra requests while the queue refills.

Keep the key for smooth transitions, but vary more than the seed and tempo.
Soft beats rotates eight opening themes; jazz, acoustic groove, ambient and
downtempo each have six. Each uses four rhythmic feels with different bass
entries. The ordering of theme, answer and quieter bridge varies by piece,
with a common final cadence. Jazz stays between 84 and 92 BPM after fitting
whole bars. Ambient uses a changing felt-note pattern, not a drum kit.
Consecutive seeds in a single style avoid the same opening theme or rhythm.
The vocabulary is finite: returns are intentional, not unique recordings.

Soft House is an optional sixth preset. Its own renderer puts a gentle kick on
each beat, separates the bass onsets from the kick, and leaves room for speech
with short keys, sparse percussion and quiet answers instead of a lead. Four
different eight-bar programs cycle with consecutive seeds, with distinct
progressions, phrasing, internal sections and 106–112 BPM even if the previous
piece fixed the key. It uses the same Worker request and queue; appending the
preset leaves existing genre choices and saved subsets intact.

The station alternates two- and three-minute pieces of 24 kHz stereo PCM.
The two persistent stereo float32 buffers (120 + 180 seconds) are 57.6 MB
(about 55 MiB), including while paused. Temporary Worker render and
transfer buffers, Web Audio resources, and render CPU add overhead. The Worker
transfers its buffers. Pausing suspends the audio clock; stopping the session
terminates the Worker and closes the audio context. No buffer is stored on disk.

## Consequences

There is no network audio request or dependency beyond the app assets. Actual
CPU and battery cost on lower-powered phones and behavior on a physical iPhone
remain unverified. Keep the flag off by default and verify on hardware before
considering mobile support. This is a separate synthesis implementation
in TypeScript, not a byte-compatible port of the earlier Python renderer.

## Review

- Start the local lab with `NUXT_PUBLIC_LEARNING_RADIO=true` and sign in as the
  lab learner. Open Study music in navigation. Playback begins only after selecting Play.
- With a built app, local lab database, and Chromium, run
  `node apps/web/test/radio-browser.mjs`. CI runs this real Chromium test against
  the production build and a disposable database. Screenshots go in
  `.screenshots/radio/`. The Node WAV export is covered by `pnpm test`.
- Export a deterministic piece independently of Nuxt:
  `node scripts/radio-wav.mjs pocket 307 120 .screenshots/radio-307.wav`.
  The last optional argument specifies a key as an integer from 0 to 11.

- For a reproducible Soft House fixture under speech, optionally set playback
  to 20% and export `node scripts/radio-wav.mjs house 627 120 .screenshots/house-627.wav 2`.
