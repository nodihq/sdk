import assert from 'node:assert/strict';
import { test } from 'node:test';
import { membership } from '../virtual-desktops/model.js';

test('New windows start here, existing ones stay put and closed ones are forgotten', () => {
  const windows = ['notes', 'clock'].map(id => ({ id, current: true, tabs: [id] }));
  assert.deepEqual(membership(windows, { notes: 1, files: 2 }, 3), { notes: 1, clock: 3 });
});

test('Joining and detaching tabs keeps the desktop of the current tab', () => {
  const tabs = ['a', 'b'];
  const group = tabs.map(id => ({ id, current: id === 'b', tabs }));
  const joined = membership(group, { a: 1, b: 2 }, 3);
  assert.deepEqual(joined, { a: 2, b: 2 });
  const split = tabs.map(id => ({ id, current: true, tabs: [id] }));
  assert.deepEqual(membership(split, joined, 1), joined);
});
