import test from 'node:test';
import assert from 'node:assert/strict';
import { crowd, fitting, inJar, pieces } from '../src/slips.ts';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));

test('one note per person keeps the entry ids', () => {
  assert.deepEqual(pieces(people(2), 2, false), [{ id: '0', entry: '0' }, { id: '1', entry: '1' }]);
});

test('one note per answer has every question of every person, mixed', () => {
  assert.deepEqual(pieces(people(2), 2, true), [
    { id: '0.0', entry: '0', question: 0 }, { id: '1.0', entry: '1', question: 0 },
    { id: '0.1', entry: '0', question: 1 }, { id: '1.1', entry: '1', question: 1 },
  ]);
});

test('what does not fit waits outside, but everyone has a note in the jar', () => {
  const names = (n: number, name: string) => Array.from({ length: n }, () => name);
  assert.equal(fitting(names(36, 'Jeremy'), 6), 36);
  assert.equal(fitting(names(96, 'Mia'), 16), 40);
  assert.equal(fitting(names(40, 'M'.repeat(30)), 5), 21);
  assert.equal(fitting(names(400, 'Mia'), 50), 50);
  assert.equal(fitting([], 0), 0);
});

test('long names make the notes small earlier', () => {
  assert.equal(crowd(['Mia', 'Leo', 'Ava']), 3);
  assert.ok(crowd(Array.from({ length: 24 }, () => 'Mia')) <= 24);
  assert.ok(crowd(Array.from({ length: 24 }, () => 'M'.repeat(30))) > 24);
});

test('taking notes out only adds new ones at the end', () => {
  const all = pieces(people(50), 8, true);
  assert.deepEqual(inJar(all, [], 40), all.slice(0, 40));
  assert.deepEqual(inJar(all, ['1.0', '3.0'], 3), [all[0], all[2], all[4]]);
  assert.deepEqual(inJar(all, all.map((p) => p.id), 40), []);
});
