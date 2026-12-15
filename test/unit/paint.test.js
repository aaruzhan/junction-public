import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanStroke, strokeDistance, strokeCentroid, MAX_POINTS } from '../../src/paint.js';

test('cleanStroke keeps a valid stroke', () => {
  const s = cleanStroke({ id: 'abc', f: 3, c: '#ff0000', w: 4, b: 1, p: [10, 20, 30, 40], t: 5 });
  assert.deepEqual(s, { id: 'abc', f: 3, c: '#ff0000', w: 4, b: 1, p: [10, 20, 30, 40], t: 5 });
});

test('cleanStroke rejects malformed input', () => {
  assert.equal(cleanStroke(null), null);
  assert.equal(cleanStroke('x'), null);
  assert.equal(cleanStroke({ f: 99, p: [1, 2] }), null, 'face out of range');
  assert.equal(cleanStroke({ f: 1.5, p: [1, 2] }), null, 'face not an integer');
  assert.equal(cleanStroke({ f: 1, p: 'x' }), null, 'points not an array');
  assert.equal(cleanStroke({ f: 1, p: [1] }), null, 'too few points');
  assert.equal(cleanStroke({ f: 1, p: new Array(MAX_POINTS * 2 + 2).fill(1) }), null, 'too many points');
});

test('cleanStroke sanitises untrusted fields', () => {
  const s = cleanStroke({ id: 'x'.repeat(100), f: 0, c: '<img src=x>', w: 999, b: 7, p: [1.4, 2.6, 'a', 3] });
  assert.equal(s.id.length, 40);
  assert.equal(s.c, '#ffffff');
  assert.equal(s.w, 40);
  assert.equal(s.b, 0);
  assert.deepEqual(s.p, [1, 3], 'rounded, non-numbers dropped, odd length trimmed');
});

test('strokeDistance measures from the edge of the line', () => {
  const s = { p: [0, 0, 100, 0], w: 4 };
  assert.equal(strokeDistance(s, 50, 10), 8);
  assert.equal(strokeDistance(s, -10, 0), 8, 'beyond the end');
  assert.equal(strokeDistance({ p: [0, 0], w: 2 }, 3, 4), 4, 'single point');
});

test('strokeCentroid averages the points', () => {
  assert.deepEqual(strokeCentroid({ p: [0, 0, 10, 20, 20, 40] }), { x: 10, y: 20 });
});
