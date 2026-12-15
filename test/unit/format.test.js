import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, relativeTime } from '../../src/format.js';

test('toCsv escapes quotes and starts with a BOM', () => {
  const csv = toCsv({
    strokes: [{ key: 'u/1', author: 'u', f: 2, c: '#fff000', w: 4, b: 0, p: [1, 2, 3, 4], t: 0 }],
    hidden: new Set(['u/1']),
    reportCounts: new Map([['u/1', 2]]),
    people: [{ id: 'u', city: 'Almaty', quote: 'say "hi"', lang: 'en', t: 1000 }],
  });
  assert.ok(csv.startsWith('﻿key,author,face'));
  const lines = csv.slice(1).split('\n');
  assert.equal(lines[1], '"u/1","u","2","#fff000","4","0","2","1970-01-01T00:00:00.000Z","true","2"');
  assert.equal(lines[4], '"u","Almaty","say ""hi""","en","1970-01-01T00:00:01.000Z"');
});

test('relativeTime picks a sensible unit', () => {
  const now = 10_000_000;
  assert.equal(relativeTime(now - 5 * 60_000, 'en', now), '5 minutes ago');
  assert.equal(relativeTime(now - 2 * 86_400_000, 'en', now), '2 days ago');
});
