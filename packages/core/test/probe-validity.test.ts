import { expect, test } from "vite-plus/test";

// Countermodels for the checker, in milliseconds on one clock. Neither
// scheduler policy nor pool membership is a fact supplied by the open stem.
type Call = { entry: number; returned: number; ready: number; uninterrupted: boolean };
function possible(call: Call, interval: [number, number], maySuspend: boolean) {
  const [start, end] = interval;
  if (call.entry >= call.returned || start < call.ready || end <= start) return false;
  if (start >= call.returned || end <= call.entry) return true;
  return maySuspend && !call.uninterrupted && call.entry < start && end < call.returned;
}

test("measured continuous occupation gives away the answer even under an interruptible policy", () => {
  const measured = { entry: 0, returned: 160, ready: 20, uninterrupted: true };
  for (const maySuspend of [true, false]) {
    expect(possible(measured, [55, 56], maySuspend)).toBe(false);
    expect(possible(measured, [161, 162], maySuspend)).toBe(true);
  }
  // Recording entry and return without voluntary pauses leaves suspension open.
  const unobserved = { entry: 0, returned: 210, ready: 30, uninterrupted: false };
  for (const maySuspend of [true, false]) {
    expect(possible(unobserved, [29, 30], maySuspend)).toBe(false);
    expect(possible(unobserved, [55, 56], maySuspend)).toBe(maySuspend);
    expect(possible(unobserved, [211, 212], maySuspend)).toBe(true);
    const starter = { ...unobserved, returned: 1 };
    for (const interval of [
      [55, 56],
      [211, 212],
    ] as const)
      expect(possible(starter, [...interval], maySuspend)).toBe(true);
  }
});

type Pool = { slots: number; releases: number[]; submitted: number; callback: number };
function earliest({ slots, releases, submitted }: Pool) {
  if (slots < 1 || releases.length > slots || releases.some((t) => t < 0))
    throw new RangeError("Invalid occupancy");
  return releases.length === slots ? Math.max(submitted, Math.min(...releases)) : submitted;
}
function stages(pool: Pool, start: number, finish: number, member = true) {
  const { submitted, callback } = pool;
  if (start < (member ? earliest(pool) : submitted) || finish < start || callback < finish)
    throw new RangeError("Impossible trace");
  const parts = [start - submitted, finish - start, callback - finish];
  expect(parts.reduce((a, b) => a + b, 0)).toBe(callback - submitted);
  return parts;
}

test("three occupied slots leave two different answers even granting shared membership", () => {
  const occupied = { slots: 3, releases: [37, 61, 95], submitted: 12, callback: 58 };
  expect(earliest(occupied)).toBe(37);
  expect(earliest({ ...occupied, slots: 4 })).toBe(12);
  expect(() => earliest({ ...occupied, slots: 2 })).toThrow("occupancy");
});

test("a known total forces a lower bound while the actual start remains unknown", () => {
  const pool = { slots: 3, releases: [48, 84, 120], submitted: 16, callback: 72 };
  expect(earliest(pool) - pool.submitted).toBe(32);
  expect(pool.callback - pool.submitted).toBe(56);
  expect(24).toBeLessThan(earliest(pool)); // independent status on the free main thread
  expect(stages(pool, 50, 60)).toEqual([34, 10, 12]);
  expect(stages(pool, 60, 70)).toEqual([44, 10, 2]);
  expect(stages(pool, 18, 28, false)).toEqual([2, 10, 44]);
  expect(earliest({ ...pool, releases: [48, 84] })).toBe(16);
  expect(() => stages(pool, 47, 60)).toThrow("Impossible");
  expect(() => stages(pool, 50, 49)).toThrow("Impossible");
  expect(() => stages(pool, 65, 73)).toThrow("Impossible");
});
