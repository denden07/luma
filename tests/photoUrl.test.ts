import assert from 'node:assert/strict';
import { test } from 'node:test';
import { photoUrl } from '../src/utils/photoUrl';

test('uses the public R2 domain for image paths when configured', () => {
  assert.equal(photoUrl('/events/example/cover/photo.jpg', '', 'https://images.example.com/'),
    'https://images.example.com/events/example/cover/photo.jpg');
});

test('keeps the existing app image route when no public domain is configured', () => {
  assert.equal(photoUrl('/events/example/cover/photo.jpg', 'https://app.example.com'),
    'https://app.example.com/uploads/events/example/cover/photo.jpg');
});
