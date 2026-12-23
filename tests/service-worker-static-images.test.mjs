import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

test('caches R2 codebase images for offline use without caching other cross-origin images', async () => {
  const listeners = new Map();
  const cached = new Map();
  let online = true;
  const response = { ok: false, type: 'opaque', clone() { return this; } };
  const context = {
    URL,
    self: {
      location: { origin: 'https://app.example.com', href: 'https://app.example.com/service-worker.js?static=https%3A%2F%2Fimages.example.com%2Fcodebase%2Frelease' },
      addEventListener: (name, listener) => listeners.set(name, listener),
    },
    caches: {
      match: async request => cached.get(request.url),
      open: async () => ({ put: async (request, value) => cached.set(request.url, value) }),
    },
    fetch: async () => {
      if (!online) throw new Error('offline');
      return response;
    },
  };
  runInNewContext(await readFile(new URL('../public/service-worker.js', import.meta.url), 'utf8'), context);
  const handle = listeners.get('fetch');
  const request = { method: 'GET', destination: 'image', url: 'https://images.example.com/codebase/release/assets/icon.svg' };
  let handled;
  handle({ request, respondWith: result => { handled = result; } });
  assert.equal(await handled, response);
  online = false;
  handled = undefined;
  handle({ request, respondWith: result => { handled = result; } });
  assert.equal(await handled, response);

  handled = undefined;
  handle({ request: { ...request, url: 'https://images.example.com/events/photo.jpg' }, respondWith: result => { handled = result; } });
  assert.equal(handled, undefined);
});

test('audio and range requests bypass the service worker cache', async () => {
  const listeners = new Map();
  const context = {
    URL,
    self: {
      location: { origin: 'https://app.example.com', href: 'https://app.example.com/service-worker.js' },
      addEventListener: (name, listener) => listeners.set(name, listener),
    },
  };
  runInNewContext(await readFile(new URL('../public/service-worker.js', import.meta.url), 'utf8'), context);
  for (const request of [
    { destination: 'audio', headers: new Headers() },
    { destination: '', headers: new Headers({ Range: 'bytes=0-4' }) },
  ]) {
    let handled = false;
    listeners.get('fetch')({
      request: { ...request, method: 'GET', url: 'https://app.example.com/uploads/events/test/track.mp3' },
      respondWith: () => { handled = true; },
    });
    assert.equal(handled, false);
  }
});
