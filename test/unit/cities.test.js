import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityKey, topCities } from '../../src/cities.js';

test('spellings of the same city share a key', () => {
  assert.equal(cityKey('Алматы'), 'almaty');
  assert.equal(cityKey('almaty '), 'almaty');
  assert.equal(cityKey('Alma-Ata'), 'almaty');
  assert.equal(cityKey('Нур-Султан'), 'astana');
  assert.equal(cityKey('Шымкент.'), 'shymkent');
});

test('topCities counts and orders cities, keeping the first spelling', () => {
  const people = [{ city: 'Алматы' }, { city: 'almaty' }, { city: 'Astana' }, { city: '' }, {}];
  assert.deepEqual(topCities(people), [
    { name: 'Алматы', n: 2 },
    { name: 'Astana', n: 1 },
  ]);
  assert.equal(topCities(people, 1).length, 1);
});
