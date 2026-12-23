import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { mock, test } from 'node:test';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

test('music upload validates files and R2 proxy forwards byte ranges', async () => {
  process.env.STORAGE_PROVIDER = 'r2';
  process.env.R2_ACCOUNT_ID = 'test-account';
  process.env.R2_ACCESS_KEY_ID = 'test-key';
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
  process.env.R2_BUCKET = 'test-bucket';
  const commands: unknown[] = [];
  const send = mock.method(S3Client.prototype, 'send', async (command: unknown) => {
    commands.push(command);
    if (command instanceof GetObjectCommand) {
      return { Body: Readable.from([Buffer.from('ID3x')]), ContentType: 'audio/mpeg', ContentLength: 4, ContentRange: 'bytes 0-3/8', AcceptRanges: 'bytes' };
    }
    return {};
  });
  const { default: pool } = await import('../db/index.js');
  const query = mock.method(pool, 'query', async (...args: unknown[]) => {
    const sql = String(args[0]);
    if (sql.startsWith('SELECT 1 FROM events')) {
      const values = args[1] as unknown[];
      return { rows: values[1] === 'owner' ? [{}] : [], rowCount: values[1] === 'owner' ? 1 : 0 };
    }
    assert.ok(sql.startsWith('INSERT INTO event_website_assets'));
    const values = args[1] as string[];
    return { rows: [{ id: 'music-id', storage_path: values[1], original_filename: values[2], asset_usage: values[3] }], rowCount: 1 };
  });
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const upload = (bytes: Uint8Array, name: string, type: string, host = 'owner') => {
    const body = new FormData();
    body.append('host_code', host);
    body.append('asset', new File([Uint8Array.from(bytes)], name, { type }));
    return fetch(`${base}/api/events/event/website/music`, { method: 'POST', body });
  };
  try {
    const mp3 = new TextEncoder().encode('ID3test audio');
    assert.equal((await upload(mp3, 'song.mp3', 'audio/mpeg', 'wrong')).status, 404);
    assert.equal((await upload(new TextEncoder().encode('not music'), 'song.mp3', 'audio/mpeg')).status, 400);
    assert.equal((await upload(new Uint8Array(15 * 1024 * 1024 + 1), 'big.mp3', 'audio/mpeg')).status, 413);
    const largest = new Uint8Array(15 * 1024 * 1024);
    largest.set([0x49, 0x44, 0x33]);
    assert.equal((await upload(largest, 'max.mp3', 'audio/mpeg')).status, 201);
    const response = await upload(mp3, 'song.mp3', 'audio/mpeg');
    assert.equal(response.status, 201);
    const asset = await response.json();
    assert.equal(asset.asset_usage, 'music');
    assert.match(asset.storage_path, /^\/events\/event\/website-assets\/.+\.mp3$/);
    const put = commands.find(command => command instanceof PutObjectCommand);
    assert.ok(put instanceof PutObjectCommand);
    assert.equal(put.input.ContentType, 'audio/mpeg');

    const audio = await fetch(`${base}/uploads${asset.storage_path}`, { headers: { Range: 'bytes=0-3' } });
    assert.equal(audio.status, 206);
    assert.equal(audio.headers.get('content-range'), 'bytes 0-3/8');
    assert.equal(audio.headers.get('accept-ranges'), 'bytes');
    assert.equal(await audio.text(), 'ID3x');
    const get = commands.find(command => command instanceof GetObjectCommand);
    assert.ok(get instanceof GetObjectCommand);
    assert.equal(get.input.Range, 'bytes=0-3');

    const m4a = new Uint8Array([0, 0, 0, 12, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
    const mp4Response = await upload(m4a, 'song.m4a', 'audio/mp4');
    assert.equal(mp4Response.status, 201);
    assert.match((await mp4Response.json()).storage_path, /\.m4a$/);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    query.mock.restore();
    send.mock.restore();
    await pool.end();
  }
});
