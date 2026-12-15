import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isVisible } from '../../src/visibility.js';

const NOW = 1_000_000;
const view = (over = {}) => ({
  me: { id: 'me', isAdmin: false },
  hidden: new Set(),
  banned: new Set(),
  myReports: new Set(),
  restored: new Set(),
  reportCounts: new Map(),
  delayMs: 60_000,
  now: NOW,
  ...over,
});
const old = { key: 'u1/a', author: 'u1', t: NOW - 120_000 };
const fresh = { key: 'u1/b', author: 'u1', t: NOW - 10_000 };
const mine = { key: 'me/c', author: 'me', t: NOW };

test('marks appear after the review window', () => {
  assert.equal(isVisible(old, view()), true);
  assert.equal(isVisible(fresh, view()), false);
  assert.equal(isVisible(fresh, view({ delayMs: 0 })), true);
});

test('my own marks and admins skip the review window', () => {
  assert.equal(isVisible(mine, view()), true);
  assert.equal(isVisible(fresh, view({ me: { id: 'admin', isAdmin: true } })), true);
});

test('hidden marks and banned authors are never shown', () => {
  assert.equal(isVisible(old, view({ hidden: new Set(['u1/a']) })), false);
  assert.equal(isVisible(old, view({ banned: new Set(['u1']) })), false);
  assert.equal(isVisible(old, view({ me: { id: 'a', isAdmin: true }, hidden: new Set(['u1/a']) })), false);
});

test('a mark I reported disappears for me only', () => {
  assert.equal(isVisible(old, view({ myReports: new Set(['u1/a']) })), false);
  assert.equal(isVisible(mine, view({ myReports: new Set(['me/c']) })), true);
});

test('three reports hide a mark until an admin restores it', () => {
  const reportCounts = new Map([['u1/a', 3]]);
  assert.equal(isVisible(old, view({ reportCounts })), false);
  assert.equal(isVisible(old, view({ reportCounts: new Map([['u1/a', 2]]) })), true);
  assert.equal(isVisible(old, view({ reportCounts, restored: new Set(['u1/a']) })), true);
});
