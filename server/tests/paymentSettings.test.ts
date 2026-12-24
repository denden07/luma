import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import pg from 'pg';
import sharp from 'sharp';

test('payment settings require admin authorization and publish configured details and QR images', { timeout: 30000 }, async context => {
  const schema = `payment_test_${randomUUID().replace(/-/g, '')}`;
  const setup = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000 });
  let created = false;
  try {
    try { await setup.query(`CREATE SCHEMA "${schema}"`); created = true; }
    catch { context.skip('Could not create isolated Postgres test schema'); return; }
    const client = await setup.connect();
    try {
      await client.query(`SET search_path TO "${schema}"`);
      await client.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
      await client.query(await readFile(new URL('../db/migration-add-host-code.sql', import.meta.url), 'utf8'));
    } finally { client.release(); }
    process.env.PGOPTIONS = `-c search_path=${schema}`;
    const { default: pool } = await import('../db/index.js');
    const { default: app } = await import('../app.js');
    const { createAdminSession } = await import('../middleware/adminAuth.js');
    const account = await pool.query<{ id: string }>("INSERT INTO admin_accounts (email, password_hash) VALUES ('admin@example.test', 'test') RETURNING id");
    const session = await createAdminSession(account.rows[0].id);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const headers = { cookie: `luma_admin_session=${session.token}`, 'x-csrf-token': session.csrfToken };
    try {
      assert.equal((await fetch(`${base}/admin/payment-settings`)).status, 401);
      assert.equal((await fetch(`${base}/admin/payment-settings`, { method: 'PUT', headers: { cookie: headers.cookie, 'content-type': 'application/json' }, body: '{}' })).status, 403);
      const settings = { proof_email: 'proof@example.test', proof_facebook: 'https://facebook.com/example', gcash_details: 'Account 123', maya_details: '', bank_details: 'Bank account' };
      const saved = await fetch(`${base}/admin/payment-settings`, { method: 'PUT', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(settings) });
      assert.equal(saved.status, 200);
      const publicSettings = await (await fetch(`${base}/payment-settings`)).json();
      assert.equal(publicSettings.proof_email, settings.proof_email);
      assert.equal(publicSettings.bank_details, settings.bank_details);
      assert.equal(publicSettings.has_gcash_qr, false);
      const invalid = await fetch(`${base}/admin/payment-settings`, { method: 'PUT', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ ...settings, proof_facebook: 'javascript:alert(1)' }) });
      assert.equal(invalid.status, 400);
      const form = new FormData();
      const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#ffffff' } }).png().toBuffer();
      form.append('qr', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'qr.png');
      assert.equal((await fetch(`${base}/admin/payment-settings/qr/gcash`, { method: 'POST', headers, body: form })).status, 200);
      const image = await fetch(`${base}/payment-settings/qr/gcash`);
      assert.equal(image.status, 200);
      assert.match(image.headers.get('content-type') ?? '', /^image\/png/);
      assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).width, 10);
      assert.equal((await fetch(`${base}/admin/payment-settings/qr/gcash`, { method: 'DELETE', headers })).status, 200);
      assert.equal((await fetch(`${base}/payment-settings/qr/gcash`)).status, 404);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await pool.end();
    }
  } finally {
    if (created) await setup.query(`DROP SCHEMA "${schema}" CASCADE`);
    await setup.end();
  }
});
