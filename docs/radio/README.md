# Study music: scored preview

Use `NUXT_PUBLIC_LEARNING_RADIO=scored` **only on a preview build**. Missing
or false still disables Study music. True still selects the six existing
procedural genres, including their original preferences and Worker. No change
to deployment configuration is required or intended.

In a signed-in desktop learning page, open the radio on the rail. Choose
Lo-fi, Jazz, or both, and press Play. Neither opening the controls nor
choosing a station downloads recordings or creates an audio context. With no
stored choice, both stations are selected. Preferences are account-local.
The preview reads existing volume and maps Soft beats to Lo-fi and Quiet
jazz to Jazz on first use; it never replaces the existing preference key.

## What plays

| Station | New chart                                                 | Tempo   | Length | Distinct recordings |
| ------- | --------------------------------------------------------- | ------- | ------ | ------------------- |
| Lo-fi   | [After the rain](../../apps/web/app/radio/lofi.ts)        | 80 BPM  | 2:26   | 22                  |
| Lo-fi   | [Noon Lane](../../apps/web/app/radio/noon-lane.ts)        | 88 BPM  | 2:22   | 48                  |
| Jazz    | [A table by the window](../../apps/web/app/radio/jazz.ts) | 104 BPM | 2:30   | 38                  |

These are **new arrangements for listening review**. They are not restored
scores or embedded renders of an earlier mix. Each is a full written chart:
chord voicings, bass, percussion, sparse responses and dynamics are fixed
together. There is no runtime model, random note selection, synthesizer,
looped recording or pre-rendered song in this mode.

Noon Lane uses 21 stereo guitar takes, 6 up/down shaker strokes and 3
cross-stick hits, plus 18 existing plucks, kicks and brushes. It has no piano
or cymbals. Each chord, bass pickup and occasional upper-string response is
written into the 52-bar chart. The drums thin into bars 29–30 and then return.

Lo-fi alternates its two pieces. Jazz alone repeats its one piece, with Next
unavailable. Selecting both shuffles the three scores, not their notes. This
is a short catalog, not half an hour of unique material. Changing stations
can replace a pending track but never interrupts the audible one.
An underway crossfade is allowed to finish. A failed initial load offers a
manual retry. A failed preload leaves the current piece intact and waits
2 s, then 8 s, between attempts. After the last failure, the player offers
a retry without interrupting the current piece. Pause or a station change
cancels the pending work.

An offline Web Audio graph decodes the chosen notes and hits in batches
of up to six same-origin requests. It schedules two seconds of new voices
at a time on one continuous clock; a ringing note and its filters are not
restarted at a window boundary. Stereo piano and guitar recordings retain separate
mid/side processing. A live AudioContext handles the master volume, pause,
crossfades and navigation exactly as in the regular player. At most two
finished 44.1 kHz stereo float32 buffers are retained (about 100 MiB for
the longest pair, plus temporary source buffers, graph and browser overhead).
A two-piece rotation reuses both; preparing a third evicts the non-playing
entry before rendering. The browser's offline audio graph renders the
PCM; this preview still schedules it on the page rather than in a Worker.
Moving the scheduling alone would not shrink the 99.6 MiB of finished
stereo PCM. A standalone Chromium 158 run measured 2.0–4.7 s to render each
revised score, with no sampled page task over 50 ms during these individual
renders (default CPU and 4× DevTools throttling). This is a local sampler
measurement, not an end-to-end cold Play benchmark or a low-memory device
test. Before rollout, measure both on real desktop hardware and verify
desktop Safari decoding, long hidden-tab playback and power use.

## Recordings and rights

The 68 short files in [public/radio](../../apps/web/public/radio) are
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) recordings,
separate from the MIT project code. They are public static assets; the
signed-in desktop restriction applies to the player, not to asset URLs.
The [manifest](recordings.json) pins each upstream URL and its SHA-256,
the upstream license links, channel count and the SHA-256 of each shipped
derivative. The [bank](../../apps/web/app/radio/bank.ts) maps score names
to filenames containing the first 12 hex digits of the derivative hash.
Change the filename whenever the audio changes.

- [FreePats Upright Piano KW](https://github.com/freepats/upright-piano-KW/tree/570f6c60ed2eff67accad3b85d5b452e57a3ad28), Kawai recorded by Gonzalo and Roberto.
- [Karoryfer Sneakybass](https://github.com/sfzinstruments/karoryfer.sneakybass/tree/cc1a67e5c913678b85eaad1a3b5cb180d3be3e2d), plucked bass.
- [Karoryfer Swirly Drums](https://github.com/sfzinstruments/karoryfer.swirly-drums/tree/c40dafe0011cb2e54c0c220ff0fa308a11fc60f5), snare, foot hat and ride.
- [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums/tree/9f04cf9a734527edfbb0a4eee1f674e45bbf71bc), kick, shaker and snare cross-stick.
- [FreePats Electric Guitar FSBS clean](https://github.com/freepats/electric-guitar-FSBS-clean/blob/192cf0d9bf2c4ba6ead8e3524ba3f78818e4fe91/README.txt), bridge pickup.

Derivatives were trimmed and faded with FFmpeg, resampled to 44.1 kHz and
encoded with libvorbis. The upright retains stereo at quality 5, up to 2.96 s
with a 200 ms fade. Mono limits (seconds / fade ms / kbps): bass 2.03/140/80,
kick 0.94/130/64, hat 0.60/110/52, brush 0.94/150/59, ride 1.48/200/64.
See [Noon Lane recording recipe](noon-lane.md) for all 30 new derivatives.
A fresh encode can have a different container hash. Do not assume automated
platform rights checks or future recordings will have the same outcome.

## Verification

Run `pnpm test apps/web/test/radio-catalog.test.ts` for chart, selection and
provenance checks. Run `node apps/web/test/radio-browser.mjs` after the
production build with the local lab database and Chromium. It tests default,
scored and regular modes. The existing radio WAV CLI exports the procedural
renderer only, not these scores. Listen in both languages on the preview
before considering rollout; automated stereo, peak and timing checks cannot
judge the arrangement.
