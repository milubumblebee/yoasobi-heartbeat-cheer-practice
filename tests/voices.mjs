import { test } from 'node:test';
import assert from 'node:assert/strict';
import defaults from '../src/song.json' with { type: 'json' };
import {
  voices,
  fillMissingReadings,
  phrases,
  spotlight,
  migrate,
  validSheet,
} from '../src/voices.ts';

// Exercise the original single-line format independently of saved voice edits.
const song = defaults.map(({ lanes, ...legacy }) => legacy);

test('project defaults and independent edits pass the writer validation', () => {
  assert.ok(validSheet(defaults, defaults));
  const rows = structuredClone(song);
  rows[1].lanes = {
    lead: [],
    girl: [{ text: 'A', rom: '', start: 15, end: 16 }],
    boy: [],
  };
  assert.ok(validSheet(rows, defaults));
  rows[1].lanes.girl[0].end = 15;
  assert.equal(validSheet(rows, defaults), false);
  assert.equal(validSheet(song.slice(1), defaults), false);
  assert.equal(validSheet([song[1], ...song.slice(1)], defaults), false);
});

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

import { splitLine, linesOf } from '../src/voices.ts';
test('one lead, three female responses, two male responses, then remove just one', () => {
  const base = song.find((r) => r.id === 35);
  const lanes = lanesFor(base);
  const [a, rest] = splitLine(lanes.girl, 127, 3);
  const [b, c] = splitLine(rest, 129, 3);
  lanes.girl = [a, b, c];
  lanes.boy = splitLine(lanes.boy, 128, 6);
  assert.equal(validLanes(lanes, 337), true);
  const row = summary(
    migrate(JSON.parse(JSON.stringify([{ ...base, lanes }])))[0],
  );
  assert.deepEqual(
    voices.map((v) => phrases([row], v).length),
    [1, 3, 2],
  );
  assert.deepEqual(
    row.lanes.girl.map((l) => l.rom),
    ['Zutto', 'tooku ni', 'mite ita'],
  );
  assert.equal(spotlight(phrases([row], 'girl'), 127).lines[0].text, b.text);
  assert.equal(spotlight(phrases([row], 'girl'), 129).lines[0].text, c.text);
  row.lanes.girl.splice(1, 1);
  assert.equal(spotlight(phrases([row], 'girl'), 128).live, false);
  assert.equal(spotlight(phrases([row], 'boy'), 128).live, true);
  assert.deepEqual(linesOf(row.lanes.lead), [lanes.lead]);
  row.lanes.boy = [];
  assert.equal(summary(row).part, 'girl');
  assert.deepEqual(phrases([row], 'boy'), []);
});
test('split rejects invalid time and cut, arrays validate every entry', () => {
  const l = { text: 'AB', rom: 'A B', start: 1, end: 3 };
  for (const args of [
    [1, 1],
    [3, 1],
    [2, 0],
    [2, 2],
    [2, NaN],
  ])
    assert.throws(() => splitLine(l, ...args));
  assert.equal(
    validLanes({ lead: [], girl: [l, { ...l, end: 1 }], boy: [] }, 337),
    false,
  );
  const lanes = { lead: [], girl: [l, { ...l, start: 0, end: 4 }], boy: [] };
  const row = summary({ ...song[1], lanes });
  assert.deepEqual([row.start, row.end], [0, 4]);
  assert.equal(spotlight(phrases([row], 'girl'), 2).lines.length, 2);
});

test('all published lines store their own reading and old drafts inherit it', () => {
  const draft = structuredClone(defaults);
  for (const row of draft) {
    for (const voice of voices) {
      for (const line of linesOf(lanesFor(row)[voice])) {
        assert.equal(typeof line.soramimi, 'string');
        delete line.soramimi;
      }
    }
  }
  assert.deepEqual(fillMissingReadings(draft, defaults), defaults);
});

test('draft upgrade preserves custom readings, blanks, timing and changed lyrics', () => {
  const rows = structuredClone(defaults);
  const { girl, boy } = rows.find(r => r.id === -2).lanes;
  girl[0].soramimi = '';
  boy[0].soramimi = '自己的空耳';
  boy[0].start += 0.1;
  const expected = structuredClone(rows);
  assert.deepEqual(fillMissingReadings(rows, defaults), expected);
  delete girl[0].soramimi;
  girl[0].text = '另一句';
  fillMissingReadings(rows, defaults);
  assert.equal(girl[0].soramimi, '');
});

test('individual overrides survive export, allow blank hints and split independently', () => {
  const rows = structuredClone(defaults);
  const { girl, boy } = rows.find(r => r.id === -2).lanes;
  const original = boy[0].soramimi;
  girl[0].soramimi = '嗚～ 喔～';
  assert.ok(validSheet(rows, defaults));
  assert.equal(JSON.parse(JSON.stringify(girl[0])).soramimi, '嗚～ 喔～');
  assert.equal(boy[0].soramimi, original);
  const [a, b] = splitLine(girl[0], 16, 3, 3, 2);
  assert.deepEqual([a.soramimi, b.soramimi], ['嗚～', '喔～']);
  girl[0].soramimi = '';
  assert.ok(validSheet(rows, defaults));
  for (const invalid of [42, null, '字'.repeat(500)]) {
    girl[0].soramimi = invalid;
    assert.equal(validSheet(rows, defaults), false);
  }
});
