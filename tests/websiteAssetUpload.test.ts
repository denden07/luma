import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('invitation photo uploads send the selected story, gallery, or share destination', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  const originalFetch = globalThis.fetch;
  try {
    const { uploadWebsiteAsset } = await server.ssrLoadModule('/src/services/websiteService.ts');
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    for (const usage of ['story', 'gallery', 'share', 'seal']) {
      globalThis.fetch = async (input, init) => {
        assert.equal(input, '/api/events/event/website/assets');
        assert.equal(init?.method, 'POST');
        assert.ok(init?.body instanceof FormData);
        assert.equal(init.body.get('host_code'), 'secret');
        assert.equal(init.body.get('asset_usage'), usage);
        assert.equal((init.body.get('asset') as File).name, 'photo.png');
        return new Response(JSON.stringify({ id: usage, asset_usage: usage }), { status: 201 });
      };
      const uploaded = await uploadWebsiteAsset('event', 'secret', file, usage);
      assert.equal(uploaded.asset_usage, usage);
    }
  } finally {
    globalThis.fetch = originalFetch;
    await server.close();
  }
});

test('photo upload controls show an accessible pending state and restore their label', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { PhotoUploadLabel } = await server.ssrLoadModule('/src/screens/websiteBuilder/WebsiteBuilder.tsx');
    const pending = renderToStaticMarkup(createElement(PhotoUploadLabel, { uploading: true, label: 'Add story photo' }));
    assert.match(pending, /role="status"/);
    assert.match(pending, /Preparing and uploading image\.\.\./);
    assert.match(pending, /<svg/);
    const idle = renderToStaticMarkup(createElement(PhotoUploadLabel, { uploading: false, label: 'Add story photo' }));
    assert.match(idle, /Add story photo/);
    assert.doesNotMatch(idle, /role="status"|<svg/);
  } finally {
    await server.close();
  }
});
