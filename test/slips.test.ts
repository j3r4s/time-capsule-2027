import test from 'node:test';
import assert from 'node:assert/strict';
import { inJar, NO_ANSWER, pieces, ROOM, total } from '../src/slips.ts';

test('one note per person keeps the entry ids', () => {
  assert.deepEqual(pieces([{ id: 'a' }, { id: 'b', answers: ['Yes', 'No'] }], 2, false), [
    { id: 'a', entry: 'a' }, { id: 'b', entry: 'b' },
  ]);
});

test('split notes follow question order and keep a note for every person', () => {
  const entries = [
    { id: 'a' }, { id: 'b', answers: [NO_ANSWER, 'Yes'] },
    { id: 'c', answers: null }, { id: 'd', answers: [NO_ANSWER, NO_ANSWER] },
    { id: 'e', answers: ['Yes', 'No'] },
  ];
  assert.deepEqual(pieces(entries, 2, true), [
    { id: 'a.0', entry: 'a', question: 0 },
    { id: 'c.0', entry: 'c', question: 0 },
    { id: 'd.0', entry: 'd', question: 0 },
    { id: 'e.0', entry: 'e', question: 0 },
    { id: 'a.1', entry: 'a', question: 1 },
    { id: 'b.1', entry: 'b', question: 1 },
    { id: 'e.1', entry: 'e', question: 1 },
  ]);
});

test('taking notes out only adds new ones at the end', () => {
  const all = pieces(Array.from({ length: 50 }, (_, i) => ({ id: String(i) })), 8, true);
  assert.equal(total(all), ROOM);
  assert.deepEqual(inJar(all, []), all.slice(0, ROOM));
  assert.deepEqual(inJar(all, ['1.0', '3.0'], 3), [all[0], all[2], all[4]]);
  assert.equal(total(all, 3), 3);
  assert.equal(total(all.slice(0, 2)), 2);
  assert.deepEqual(inJar(all, all.map((p) => p.id)), []);
});
