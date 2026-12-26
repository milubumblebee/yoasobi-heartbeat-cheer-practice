import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clapAt as cue, timeline, sheetError, points } from '../src/claps.ts';
import defaults from '../src/claps.json' with { type: 'json' };
const original = timeline({
  sections: [
    [82.22448557, 120.8459],
    [126.77056495, 188.3326],
    [191.09546598, 208.7445],
    [240.58499897, 280.6204],
    [291.30664948, 330.5072],
  ].map(([start, end]) => ({ start, end, bpm: 97, interval: 2 })),
});
const clapAt = (t) => cue(t, original);
test('project defaults are valid', () =>
  assert.equal(sheetError(defaults, 337), ''));
test('regular and custom intervals, close claps and invalid times', () => {
  const s = { start: 2, end: 6, bpm: 120, interval: 2 };
  assert.deepEqual(points(s), [2, 3, 4, 5]);
  assert.deepEqual(points({ ...s, interval: 4 }), [2, 4]);
  assert.equal(points({ ...s, interval: 1 }).length, 8);
  const track = timeline({ sections: [{ ...s, beats: [2.3, 2.4, 5] }] });
  assert.equal(cue(2.3, track).hit, true);
  assert.equal(cue(2.37, track).hit, false);
  assert.equal(cue(2.4, track).hit, true);
  for (const beats of [[], [1], [3, 3], [5, 2], [6], [null]])
    assert.ok(sheetError({ sections: [{ ...s, beats }] }, 337));
  assert.ok(sheetError({ sections: [s, s] }, 337));
  assert.ok(sheetError({ sections: [{ ...s, bpm: 0 }] }, 337));
});

test('all five sections start with a countdown and stop without an extra clap', () => {
  for (const [start, last, end] of [
    [82.2245, 120.575, 120.8459],
    [126.7706, 187.3891, 188.3326],
    [191.0955, 208.4151, 208.7445],
    [240.585, 280.1726, 280.6204],
    [291.3066, 329.6572, 330.5072],
  ]) {
    assert.equal(clapAt(start - 1).countdown, 1);
    assert.equal(clapAt(start).hit, true);
    assert.equal(clapAt(last).last, true);
    assert.equal(clapAt(last).hit, true);
    assert.ok(!clapAt(end)?.hit);
  }
  assert.equal(clapAt(331), null);
});

test('seeking and replaying use the same 162 clap cues', () => {
  let count = 0;
  let previous = false;
  for (let i = 0; i < 3370; i++) {
    const hit = clapAt(i / 10)?.hit;
    if (hit && !previous) count++;
    previous = hit;
  }
  assert.equal(count, 162);
  assert.equal(clapAt(95.8327).hit, true);
  assert.equal(clapAt(95.8326).hit, false);
});
