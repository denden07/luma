import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import app from '../app.js';
import pool from '../db/index.js';

after(async () => { await pool.end(); });

test('camera settings are editable only before opening by the host', { timeout: 15000 }, async context => {
  try { await pool.query('SELECT start_time, enabled_filters FROM events LIMIT 0'); }
  catch { context.skip('Migrated Postgres unavailable'); return; }
  const hostCode = randomUUID();
  const start = new Date(Date.now() + 86400000).toISOString();
  const nextStart = new Date(Date.now() + 172800000).toISOString();
  const event = await pool.query<{ id: string }>(
    'INSERT INTO events (name, date, start_time, enabled_filters, host_code) VALUES ($1, $2, $2, $3, $4) RETURNING id',
    ['Camera settings test', start, JSON.stringify(['original']), hostCode],
  );
  const id = event.rows[0].id;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/events/${id}/camera-settings`;
  const update = (body: Record<string, unknown>) => fetch(base, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  try {
    const settings = { host_code: hostCode, start_time: nextStart, enabled_filters: ['warm-film'] };
    assert.equal((await update({ ...settings, host_code: 'wrong' })).status, 409);
    assert.equal((await update({ ...settings, enabled_filters: [] })).status, 400);
    assert.equal((await update({ ...settings, start_time: 'invalid' })).status, 400);
    assert.equal((await update({ ...settings, start_time: new Date(Date.now() - 60000).toISOString() })).status, 409);
    await pool.query('UPDATE events SET end_time = $1 WHERE id = $2', [nextStart, id]);
    assert.equal((await update(settings)).status, 409);
    await pool.query('UPDATE events SET end_time = NULL WHERE id = $1', [id]);
    const saved = await update(settings);
    assert.equal(saved.status, 200);
    const row = await saved.json();
    assert.equal(new Date(row.start_time).toISOString(), nextStart);
    assert.deepEqual(row.enabled_filters, ['warm-film']);
    assert.equal(new Date(row.date).toISOString(), start);
    await pool.query('UPDATE events SET start_time = NOW() - INTERVAL \'1 minute\' WHERE id = $1', [id]);
    assert.equal((await update(settings)).status, 409);
  } finally {
    await pool.query('DELETE FROM events WHERE id = $1', [id]);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
