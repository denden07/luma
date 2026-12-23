import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { mock, test } from 'node:test';
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';

test('website asset deletion removes the R2 object and retains the record on storage failure', async () => {
  process.env.STORAGE_PROVIDER = 'r2';
  process.env.R2_ACCOUNT_ID = 'test-account';
  process.env.R2_ACCESS_KEY_ID = 'test-key';
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
  process.env.R2_BUCKET = 'test-bucket';
  const commands: DeleteObjectCommand[] = [];
  let failStorage = true;
  const send = mock.method(S3Client.prototype, 'send', async (command: unknown) => {
    assert.ok(command instanceof DeleteObjectCommand);
    commands.push(command);
    if (failStorage) throw new Error('Storage unavailable');
    return {};
  });
  const { default: pool } = await import('../db/index.js');
  let recordExists = true;
  const query = mock.method(pool, 'query', async (...args: unknown[]) => {
    const sql = String(args[0]);
    if (sql.startsWith('SELECT 1 FROM events')) {
      return { rows: [{}], rowCount: 1, command: 'SELECT', oid: 0, fields: [] };
    }
    if (sql.startsWith('SELECT storage_path FROM event_website_assets')) {
      return { rows: recordExists ? [{ storage_path: '/events/example/website-assets/photo.jpg' }] : [], rowCount: recordExists ? 1 : 0, command: 'SELECT', oid: 0, fields: [] };
    }
    assert.ok(sql.startsWith('DELETE FROM event_website_assets'));
    recordExists = false;
    return { rows: [], rowCount: 1, command: 'DELETE', oid: 0, fields: [] };
  });
  const log = mock.method(console, 'error', () => undefined);
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/events/example/website/assets/photo?host_code=test`;
  try {
    assert.equal((await fetch(url, { method: 'DELETE' })).status, 500);
    assert.equal(recordExists, true);
    failStorage = false;
    assert.equal((await fetch(url, { method: 'DELETE' })).status, 204);
    assert.equal(recordExists, false);
    assert.equal(commands.length, 2);
    assert.equal(commands[1].input.Bucket, 'test-bucket');
    assert.equal(commands[1].input.Key, 'events/example/website-assets/photo.jpg');
    assert.equal((await fetch(url, { method: 'DELETE' })).status, 404);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    log.mock.restore();
    query.mock.restore();
    send.mock.restore();
    await pool.end();
  }
});
