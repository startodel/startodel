import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { chart, pins, preparePlayer, sha256 } from "./fixture.mjs";

test("locks the accepted 48-bar chord chart, including the unboosted root voices", () => {
  assert.equal(
    sha256(JSON.stringify(chart)),
    "9ca82aebce9464b8876988dffbe00ca5348061e481c1663d13edde3415556133",
  );
  assert.equal(chart.length, 240);
  assert.equal(chart.filter(([, pitch]) => pitch < 56).length, 48);
  for (const [i, [at, pitch, held, gain]] of chart.entries()) {
    assert(at >= 0 && (i === 0 || at >= chart[i - 1][0]));
    assert(
      Number.isInteger(pitch) && pitch >= 44 && pitch <= 68 && held > 0 && gain > 0 && gain < 1,
    );
  }
  assert.equal(Object.keys(pins.bank_sha256).length, 9);
  for (const [file, digest] of Object.entries(pins.bank_sha256)) {
    assert.match(file, /^[A-G]s?[2-4]\.mp3$/);
    assert.match(digest, /^[0-9a-f]{64}$/);
  }
});

test("replaces only the foreground layer and retains transport/drum sentinel bytes", () => {
  const fixture = [
    '  import Snare from "../lib/engine/Drums/Snare";',
    "  const pn = new Piano(() => (pianoLoaded = true)).sampler;",
    "  const upstreamGroove = 156;",
    "      chords.start(0);",
    "  function playChord() { throw Error('replaced'); }",
    "  function toggle() { return upstreamGroove; }",
  ].join("\n");
  const actual = preparePlayer(fixture);
  assert.match(actual, /upstreamGroove = 156/);
  assert.match(actual, /written.start\(0\)/);
  assert.match(actual, /nextChord\(\)/);
  assert(!actual.includes("'replaced'"));
  assert.throws(() => preparePlayer(fixture + fixture));
  assert.throws(() => preparePlayer("other engine"));
});
