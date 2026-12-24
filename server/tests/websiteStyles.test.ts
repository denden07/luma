import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express from 'express';
import pool from '../db/index.js';
import websitesRouter from '../routes/websites.js';

test('website API accepts legacy and new heading styles and rejects invalid styles', async () => {
  const app = express();
  app.use(express.json(), websitesRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/event/website`;
  const document = {
    schema_version: 1,
    template_id: 'garden',
    theme: { palette_id: 'garden', font_pair_id: 'editorial' },
    sections: [{ id: 'hero', type: 'hero', visible: true, content: {} }],
  };
  const save = async (theme: Record<string, unknown>) => {
    const response = await fetch(url, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ host_code: '', document: { ...document, theme } }),
    });
    return response.status;
  };
  try {
    assert.equal(await save(document.theme), 404);
    for (const texture_id of ['paper', 'sandy', 'gritty', 'cloth', 'none']) {
      assert.equal(await save({ ...document.theme, texture_id }), 404);
    }
    assert.equal(await save({ ...document.theme, texture_id: 'invalid' }), 400);
    assert.equal(await save({ ...document.theme, texture_id: 123 }), 400);
    assert.equal(await save({ ...document.theme, font_pair_id: 'cursive', section_font_id: 'classic' }), 404);
    assert.equal(await save({ ...document.theme, section_font_id: 'cursive' }), 404);
    assert.equal(await save({ ...document.theme, section_font_id: 'inherit' }), 404);
    assert.equal(await save({ ...document.theme, detail_font_id: 'cursive' }), 404);
    assert.equal(await save({ ...document.theme, font_pair_id: 'elegant-script', section_font_id: 'elegant-script', detail_font_id: 'elegant-script' }), 404);
    assert.equal(await save({ ...document.theme, detail_font_id: 'default' }), 404);
    assert.equal(await save({ ...document.theme, background_photo_path: '/background.jpg' }), 404);
    assert.equal(await save({ ...document.theme, background_photo_path: 123 }), 400);
    assert.equal(await save({ ...document.theme, music_path: '/events/event/track.mp3' }), 404);
    assert.equal(await save({ ...document.theme, music_path: 123 }), 400);
    assert.equal(await save({ ...document.theme, detail_font_id: 'invalid' }), 400);
    assert.equal(await save({ ...document.theme, section_font_id: 'invalid' }), 400);
    assert.equal(await save({ ...document.theme, font_pair_id: 'invalid' }), 400);
    const upload = async (usage: string) => {
      const body = new FormData();
      body.append('host_code', '');
      body.append('asset_usage', usage);
      body.append('asset', new File(['image'], 'seal.png', { type: 'image/png' }));
      return (await fetch(`${url}/assets`, { method: 'POST', body })).status;
    };
    assert.equal(await upload('seal'), 404);
    assert.equal(await upload('background'), 404);
    assert.equal(await upload('invalid'), 400);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await pool.end();
  }
});
