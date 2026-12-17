# Local Lo-fi pilot

This development-only path uses the signed-in desktop Study music panel.
It adds no production station. `true`, `scored`, flag off, and scored Jazz
remain unchanged. `scored-local` does not enable playback in production.

1. Prepare a clean local [LoFi Engine at 656e373](https://github.com/meel-hd/lofi-engine/tree/656e373ae2aef7de5782ad3aab1d7a036917f288)
   checkout, then `pnpm install --frozen-lockfile` inside it.
2. Supply your own authorized local `piano-electric` one-shots pinned in
   [NonStop at 9e42009](https://github.com/AryanNanda17/NonStop-Lofi-Vibe-Generator/tree/9e420099225991551cec01a0531b550a327d5ee4/src/assets/samples/instruments/piano-electric).
   Only the nine filenames and SHA-256 values in `pins.json` are needed.
3. From Startodel run `node scripts/lofi-pilot/serve.mjs /path/to/lofi-engine /path/to/piano-electric`.
   It verifies every input, stages in a temporary directory, and binds
   only `127.0.0.1:4197`. It does not download the bank.
4. Run `NUXT_PUBLIC_LEARNING_RADIO=scored-local pnpm dev`, sign in to a local
   learner account on desktop, open Study music and press Play when ready.
   Leave the volume at 100% to compare with the accepted two-minute clip.

The first-party chart contains 192 upper notes (+1.5 dB versus the first
hybrid), 48 unchanged low roots, and no separate guitar replies. The
private renderer uses the original engine's drums, tempo, swing, dropouts,
FX and master with the seed from the approved capture. It renders in real
time; it does not play the MP3. The pilot stops after 120 seconds of active
playback (pauses do not count) and prepares a fresh instance without playing
again automatically. Browser timing jitter can differ between runs.

The frame is a separate origin, with a fixed loopback URL and a strict
per-frame message handshake. It does not receive learner data. If loading
or playback fails, the same panel falls back to the existing scored radio
and waits for the next Play click. The existing session owns teardown.

Verify with `pnpm test scripts/lofi-pilot/fixture.test.mjs apps/web/test/radio-catalog.test.ts`
and `PLAYWRIGHT_ROOT=apps/web node scripts/lofi-pilot/smoke.mjs /path/to/lofi-engine /path/to/piano-electric`
(`CHROME` can point to an existing Chromium). The smoke exercise accelerates
the silent end marker by default after verifying its 120-second audio-clock
deadline. Set `LOFI_PILOT_REALTIME=1` to exercise the full two-minute cutoff.

## Release boundary

The [LoFi Engine license](https://github.com/meel-hd/lofi-engine/blob/656e373ae2aef7de5782ad3aab1d7a036917f288/LICENSE)
and [NonStop project license](https://github.com/AryanNanda17/NonStop-Lofi-Vibe-Generator/blob/9e420099225991551cec01a0531b550a327d5ee4/LICENSE)
describe software; no asset-specific redistribution grant for the reference
one-shots was found. The public tree does not contain reference source,
recordings, the approved MP3, or runtime hotlinks. Before production,
verify attribution and distribution terms of every used recording and
review production packaging. Until then keep the private pilot and the
existing CC0 renderer separate.
