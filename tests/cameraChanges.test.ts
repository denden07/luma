import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';
import { applyCameraControls, enableContinuousAutofocus } from '../src/utils/cameraControls';

test('continuous autofocus is enabled only when the camera supports it', async () => {
  const applied: MediaTrackConstraints[] = [];
  const track = {
    getCapabilities: () => ({ focusMode: ['manual', 'continuous'] }),
    getConstraints: () => ({ width: { ideal: 1440 } }),
    applyConstraints: async (constraints?: MediaTrackConstraints) => { if (constraints) applied.push(constraints); },
  };
  await enableContinuousAutofocus(track);
  assert.deepEqual(applied, [{ width: { ideal: 1440 }, advanced: [{ focusMode: 'continuous' }] }]);

  await enableContinuousAutofocus({ ...track, getCapabilities: () => ({ focusMode: ['manual'] }) });
  assert.equal(applied.length, 1);
});

test('camera control changes retain autofocus, zoom and torch without stale values', async () => {
  let constraints: MediaTrackConstraints = { width: { ideal: 1440 } };
  const track = {
    getCapabilities: () => ({ focusMode: ['continuous'] }),
    getConstraints: () => constraints,
    applyConstraints: async (next?: MediaTrackConstraints) => {
      await new Promise(resolve => setTimeout(resolve, 1));
      constraints = next ?? {};
    },
  };
  await enableContinuousAutofocus(track);
  await Promise.all([
    applyCameraControls(track, { zoom: 2 }),
    applyCameraControls(track, { torch: true }),
  ]);
  await applyCameraControls(track, { torch: false });
  assert.deepEqual(constraints, {
    width: { ideal: 1440 },
    advanced: [{ focusMode: 'continuous' }, { zoom: 2 }, { torch: false }],
  });
});

test('autofocus failure is logged and does not prevent later camera controls', async (context) => {
  const warning = context.mock.method(console, 'warn', () => {});
  let attempts = 0;
  const track = {
    getCapabilities: () => ({ focusMode: ['continuous'] }),
    getConstraints: () => ({}),
    applyConstraints: async () => {
      attempts++;
      if (attempts === 1) throw new Error('Focus unavailable');
    },
  };
  await enableContinuousAutofocus(track);
  assert.equal(warning.mock.callCount(), 1);
  await applyCameraControls(track, { zoom: 2 });
  assert.equal(attempts, 2);
});

test('camera landing shows branding, event details and a camera action', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { default: Landing } = await server.ssrLoadModule('/src/screens/Landing.tsx');
    const render = (coverPhotoUrl?: string) => renderToStaticMarkup(createElement(
      MemoryRouter, null, createElement(Landing, { eventName: 'Avery & Jordan', coverPhotoUrl }),
    ));
    const landing = render();
    assert.match(landing, /madetogetherlogo-transparent\.png/);
    assert.match(landing, /Avery &amp; Jordan/);
    assert.match(landing, /lucide-camera/);
    assert.match(landing, /Let&#x27;s take photos/);
    assert.match(render('/cover.jpg'), /has-cover-photo/);
  } finally {
    await server.close();
  }
});

test('in-app browser detection distinguishes embedded browsers from regular browsers', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { isInAppBrowser, androidBrowserIntent } = await server.ssrLoadModule('/src/utils/inAppBrowser.ts');
    const embedded = [
      'Mozilla/5.0 (Linux; Android) [FBAN/Orca;FBAV/400]',
      'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/MessengerForiOS;FBAV/400]',
      'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/400]',
      'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 Instagram 300.0',
      'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 TikTok',
      'Mozilla/5.0 (Linux; Android 13; Pixel 7; wv) AppleWebKit/537.36 Version/4.0 Chrome/120.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Version/4.0 Chrome/120.0 Mobile Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
    ];
    const regular = [
      'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/120.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 FxiOS/120.0 Mobile/15E148 Safari/605.1.15',
      'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 SamsungBrowser/23.0 Chrome/115.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0',
    ];
    for (const userAgent of embedded) assert.equal(isInAppBrowser(userAgent), true, userAgent);
    for (const userAgent of regular) assert.equal(isInAppBrowser(userAgent), false, userAgent);
    assert.equal(androidBrowserIntent('https://example.com/e/event?guest=one#photos'), 'intent://example.com/e/event?guest=one#photos#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end');
    assert.throws(() => androidBrowserIntent('javascript:alert(1)'));
  } finally {
    await server.close();
  }
});

test('upload panel reflects the current photos after a deletion', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { default: UploadPanel } = await server.ssrLoadModule('/src/components/UploadPanel.tsx');
    const render = (photos: Array<{ id: string; status: string }>) =>
      renderToStaticMarkup(createElement(UploadPanel, { eventId: 'event', photos, onUploadComplete: async () => {} }));
    assert.match(render([{ id: 'one', status: 'local' }, { id: 'two', status: 'failed' }]), /Upload 2 photos/);
    assert.match(render([{ id: 'two', status: 'failed' }]), /Upload 1 photo/);
    assert.equal(render([{ id: 'uploaded', status: 'uploaded' }]), '');
    assert.equal(render([]), '');
  } finally {
    await server.close();
  }
});
