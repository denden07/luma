import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { storeZip } from './store-zip.js';

function fixture(name, bytes) {
  return {
    name,
    size: bytes.length,
    async *open() {
      yield bytes.subarray(0, 3);
      yield bytes.subarray(3);
    },
  };
}

async function collect(chunks) {
  const parts = [];
  for await (const part of chunks) parts.push(part);
  return Buffer.concat(parts);
}

test('streams a ZIP with working offsets, checksums and exact original bytes', async () => {
  const files = [
    { name: 'first.jpg', bytes: Buffer.from([1, 0, 2, 255, 3, 9]) },
    { name: 'café.webp', bytes: Buffer.from([20, 40, 60, 80]) },
  ];
  const { size, chunks } = storeZip(files.map(({ name, bytes }) => fixture(name, bytes)));
  const archive = await collect(chunks);
  assert.equal(archive.length, size);
  const zip = await JSZip.loadAsync(archive, { checkCRC32: true });
  assert.deepEqual(Object.keys(zip.files), files.map(file => file.name));
  for (const { name, bytes } of files) {
    assert.deepEqual(await zip.file(name).async('nodebuffer'), bytes);
  }
});

test('refuses to complete if a source length differs from its manifest', async () => {
  const input = fixture('photo.jpg', Buffer.from([1, 2, 3, 4]));
  for (const size of [3, 5]) {
    await assert.rejects(collect(storeZip([{ ...input, size }]).chunks), /ZIP input changed/);
  }
});
