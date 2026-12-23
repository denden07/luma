import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { rmdir } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { test } from 'node:test';

test('local music upload, draft, publish and ranged playback', async context => {
  const database = new URL(process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/madetogether');
  if (!['localhost', '127.0.0.1', '::1'].includes(database.hostname) || database.pathname !== '/madetogether' ||
      (process.env.STORAGE_PROVIDER && process.env.STORAGE_PROVIDER !== 'local')) {
    context.skip('Requires the local madetogether database and local storage');
    return;
  }
  const { default: pool } = await import('../db/index.js');
  const { deleteImage } = await import('../storage.js');
  const { default: app } = await import('../app.js');
  let eventId: string | undefined;
  let path: string | undefined;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const hostCode = randomUUID();
    const event = await pool.query<{ id: string }>(
      'INSERT INTO events (name, date, host_code) VALUES ($1, NOW(), $2) RETURNING id',
      ['Music test', hostCode],
    );
    eventId = event.rows[0].id;
    const form = new FormData();
    form.append('host_code', hostCode);
    form.append('asset', new File(['ID3test-audio'], 'test.mp3', { type: 'audio/mpeg' }));
    const upload = await fetch(`${base}/api/events/${eventId}/website/music`, { method: 'POST', body: form });
    assert.equal(upload.status, 201);
    const asset = await upload.json();
    path = asset.storage_path;
    assert.ok(path);

    const document = {
      schema_version: 1, template_id: 'garden',
      theme: { palette_id: 'garden', font_pair_id: 'editorial', music_path: path },
      sections: [{ id: 'hero', type: 'hero', visible: true, content: {} }],
    };
    const save = await fetch(`${base}/api/events/${eventId}/website`, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ host_code: hostCode, document }),
    });
    assert.equal(save.status, 200);
    const slug = `${eventId}-music-test`;
    const publish = await fetch(`${base}/api/events/${eventId}/website/publish`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ host_code: hostCode, slug }),
    });
    assert.equal(publish.status, 200);
    const published = await (await fetch(`${base}/api/websites/${slug}`)).json();
    assert.equal(published.published_document.theme.music_path, path);
    const range = await fetch(`${base}/uploads${path}`, { headers: { Range: 'bytes=0-2' } });
    assert.equal(range.status, 206);
    assert.equal(await range.text(), 'ID3');
  } finally {
    if (path) await deleteImage(path);
    if (eventId) {
      await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
      const eventDir = resolve(process.env.UPLOAD_DIR || './uploads', 'events', eventId);
      if (path) {
        await rmdir(resolve(eventDir, 'website-assets'));
        await rmdir(eventDir);
      }
    }
    server.closeAllConnections();
    await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
    await pool.end();
  }
});
