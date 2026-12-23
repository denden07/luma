import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmedGuestNames, parseNames, removeNameAt, wheelRotation } from '../src/utils/namePicker';

test('only confirmed attending guests are loaded, including duplicate names', () => {
  assert.deepEqual(confirmedGuestNames([
    { full_name: 'Alex', rsvp_status: 'attending' },
    { full_name: 'Sam', rsvp_status: 'declined' },
    { full_name: 'Jordan', rsvp_status: 'undecided' },
    { full_name: 'Taylor', rsvp_status: null },
    { full_name: 'Alex', rsvp_status: 'attending' },
  ]), ['Alex', 'Alex']);
});

test('names ignore blank lines and removal only removes the selected duplicate', () => {
  const names = parseNames(' Alex \r\n\nSam\nAlex\n ');
  assert.deepEqual(names, ['Alex', 'Sam', 'Alex']);
  assert.deepEqual(removeNameAt(names, 2), ['Alex', 'Sam']);
});

test('wheel stops with the selected slice centered at the pointer across spins', () => {
  let rotation = 0;
  for (const [index, count] of [[0, 1], [1, 3], [0, 2], [6, 7]]) {
    const next = wheelRotation(rotation, index, count);
    assert.ok(next >= rotation + 1800);
    const pointer = (next + (index + 0.5) * 360 / count) % 360;
    assert.ok(Math.min(pointer, 360 - pointer) < 1e-9);
    rotation = next;
  }
});
