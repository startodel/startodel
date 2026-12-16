# 0059. Generate Study music in the browser

Status: Proposed

## Context

Some learners want quiet instrumental music while reading a Lesson or moving
through a Track. Music is optional, not part of a Track, and should not follow a
learner into a new tab or account. A separate account setting, remote stream, or
server render would add persistence and infrastructure that this prototype
does not need.

## Decision

Offer Study music in the account menu of the signed-in learning shell, behind
`NUXT_PUBLIC_LEARNING_RADIO=true` (off by default). Starting and stopping are
explicit. Switching routes within the learning shell preserves the current
playback; leaving it, changing accounts, signing out, or reloading stops the
station. Only the selected genres and volume are stored in the browser, scoped to the
signed-in account. No audio, seed or playback state persists. The player implementation
and its dependencies are lazy-loaded when an eligible learner opens the account
menu. Guests and flag-off sessions do not download them. The generator is a
separate Worker loaded only on Play.

Synthesize instrumental arrangements from a seed, without samples or a model.
A Web Worker renders a piece only after the learner requests audio and stays
one piece ahead. Keep the key stable, shuffle only among selected genres without
consecutive repeats, and schedule a 1.2-second overlap on the Web Audio clock,
not a tab timer. A late render fades in when ready. Volume is
low by default and adjustable from the same menu.

The renderer admits only one, two, or three minutes of 24 kHz stereo PCM per
request. The station uses one-minute pieces on narrow displays: two persistent
decoded stereo float32 buffers are 23.04 MB (about 22 MiB). Elsewhere, the station
rotates one-, two-, and three-minute pieces, so the largest persistent pair
(120 + 180 seconds) is 57.6 MB (about 55 MiB). Temporary Worker render and
transfer buffers, Web Audio resources, and render CPU add overhead. The Worker
transfers its buffers, and Stop terminates the Worker and closes the audio
context. No buffer is stored on disk.

## Consequences

There is no network audio request or dependency beyond the app assets. Actual
CPU and battery cost on lower-powered phones and behavior on a physical iPhone
remain unverified. Keep the flag off by default and verify on hardware before
making the feature generally available. This is a separate synthesis implementation
in TypeScript, not a byte-compatible port of the earlier Python renderer.

## Review

- Start the local lab with `NUXT_PUBLIC_LEARNING_RADIO=true` and sign in as the
  lab learner. Open the account menu. Playback begins only after selecting Play.
- With a built app, local lab database, and Chromium, run
  `node apps/web/test/radio-browser.mjs`. CI runs this real Chromium test against
  the production build and a disposable database. Screenshots go in
  `.screenshots/radio/`. The Node WAV export is covered by `pnpm test`.
- Export a deterministic piece independently of Nuxt:
  `node scripts/radio-wav.mjs pocket 307 60 .screenshots/radio-307.wav`.
  The last optional argument specifies a key as an integer from 0 to 11.
