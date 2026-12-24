import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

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

test('Messenger detection and browser guidance preserve the current link', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { isMessengerBrowser, androidBrowserIntent } = await server.ssrLoadModule('/src/utils/messengerBrowser.ts');
    assert.equal(isMessengerBrowser('Mozilla/5.0 (Linux; Android) [FBAN/Orca;FBAV/400]'), true);
    assert.equal(isMessengerBrowser('Mozilla/5.0 (iPhone) [FBAN/MessengerForiOS;FBAV/400]'), true);
    assert.equal(isMessengerBrowser('Mozilla/5.0 (iPhone) Version/17.0 Mobile Safari/604.1'), false);
    assert.equal(isMessengerBrowser('Mozilla/5.0 [FBAN/FBIOS;FBAV/400]'), false);
    assert.equal(androidBrowserIntent('https://example.com/e/event?guest=one'), 'intent://example.com/e/event?guest=one#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end');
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
