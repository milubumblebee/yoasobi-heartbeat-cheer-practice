import { test } from 'node:test';
import assert from 'node:assert/strict';
import song from '../src/song.json' with { type: 'json' };
import { voices, phrases, spotlight, migrate } from '../src/voices.ts';

const at = (t) =>
  voices.map((v) => {
    const s = spotlight(phrases(song, v), t);
    return s.live ? s.lines[0].text : null;
  });
test('no cue at 0:06, first chorus preserved', () => {
  assert.deepEqual(at(6.72), [null, null, null]);
  assert.deepEqual(at(15), [null, 'Ooh-oh', 'Ooh-oh']);
});
test('legacy import preserves other custom timing', () => {
  const old = structuredClone(song);
  old[0].end = 6.72;
  old[1].enter = 15.2;
  old.splice(1, 0, { id: -1, jp: 'Ooh' });
  const result = migrate(old);
  assert.equal(result.length, song.length);
  assert.equal(result[0].end, 14.73);
  assert.equal(result[1].enter, 15.2);
});
test('separate responses and simultaneous lyrics', () => {
  assert.deepEqual(at(58.3), ['いつも', 'いつも', null]);
  assert.deepEqual(at(59), [null, null, 'いつも']);
  assert.deepEqual(at(167), ['いつも', '誰も', '誰も']);
});
test('only the lead is active before a tail', () => {
  assert.deepEqual(at(34).slice(1), [null, null]);
  assert.deepEqual(at(36).slice(1), ['うるさくて', 'うるさくて']);
});

import { lanesFor, summary, validLanes, backingAt } from '../src/voices.ts';
test('independent voices survive export and drive seat intervals across adjacent lines', () => {
  const old = song.find((r) => r.id === 39);
  const lanes = lanesFor(old);
  lanes.girl.text = '女聲';
  assert.equal(lanes.boy.text, old.cue);
  Object.assign(lanes.girl, { start: 163, end: 165 });
  Object.assign(lanes.boy, { text: '男聲', start: 164, end: 167.2 });
  const row = summary(
    migrate(JSON.parse(JSON.stringify([{ ...old, lanes }])))[0],
  );
  assert.equal(row.start, 163);
  assert.equal(row.end, 167.2);
  const tracks = voices.map((voice) => ({
    voice,
    items: phrases([row], voice),
  }));
  assert.deepEqual(
    backingAt(tracks, 163).map((p) => p.voice),
    ['girl'],
  );
  assert.deepEqual(
    backingAt(tracks, 164).map((p) => p.text),
    ['女聲', '男聲'],
  );
  assert.deepEqual(
    backingAt(tracks, 165).map((p) => p.voice),
    ['boy'],
  );
  assert.equal(backingAt(tracks, 167.2).length, 0);
  assert.equal(spotlight(tracks[0].items, 163).live, false);
  assert.equal(spotlight(tracks[0].items, 164).lines[0].text, old.jp);
});
test('rest, invalid times and malformed lanes', () => {
  const lanes = lanesFor(song.find((r) => r.id === 39));
  lanes.boy = null;
  assert.equal(validLanes(lanes, 337), true);
  assert.equal(validLanes({}, 337), false);
  assert.equal(
    validLanes({ ...lanes, lead: { ...lanes.lead, text: '' } }, 337),
    false,
  );
  for (const end of [null, '', 0, lanes.girl.start, 338, Infinity]) {
    assert.equal(
      validLanes({ ...lanes, girl: { ...lanes.girl, end } }, 337),
      false,
    );
  }
  assert.deepEqual(phrases([{ ...song[0], lanes }], 'boy'), []);
});
