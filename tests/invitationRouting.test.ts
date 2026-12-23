import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import app from '../server/app';
import pool from '../server/db/index';

test('clean invitation paths return published preview metadata without affecting reserved routes', async t => {
  const originalDirectory = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), 'luma-invitation-'));
  await mkdir(join(directory, 'dist'));
  await writeFile(join(directory, 'dist', 'index.html'), '<html><head><meta property="og:title" content="generic" /><title>generic</title></head><body></body></html>');
  process.chdir(directory);
  t.after(async () => {
    process.chdir(originalDirectory);
    await rm(directory, { recursive: true, force: true });
  });

  const query = t.mock.method(pool, 'query', async (_sql, values) => ({
    rows: values?.[0] === 'alex-and-sam' ? [{
      event_id: 'c737d8b8-8cb5-4636-8c69-a28ef4d5dab4',
      event_name: 'Alex and Sam',
      published_document: { sections: [{ type: 'hero', content: {
        couple_names: 'Alex & Sam', message: 'Join our celebration', share_title: 'Old title', share_description: 'Old description',
      } }] },
    }] : [],
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;

  const response = await fetch(`${base}/alex-and-sam?utm_source=share`, { headers: { 'x-forwarded-proto': 'https' } });
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /og:title" content="Alex &amp; Sam"/);
  assert.match(html, /og:description" content="Join our celebration"/);
  assert.doesNotMatch(html, /Old title|Old description/);
  assert.match(html, /og:url" content="https:\/\/127\.0\.0\.1:\d+\/alex-and-sam"/);
  assert.equal(response.headers.get('cache-control'), 'no-store');

  const vercelResponse = await fetch(`${base}/api/index?invitation_slug=alex-and-sam`);
  assert.match(await vercelResponse.text(), /og:title" content="Alex &amp; Sam"/);
  const missing = await fetch(`${base}/not-published`);
  assert.match(await missing.text(), /og:title" content="generic"/);
  const callsBeforeReserved = query.mock.callCount();
  assert.equal((await fetch(`${base}/host`)).status, 404);
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
  assert.equal(query.mock.callCount(), callsBeforeReserved);
});
