import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { uploadImages } from '../deploy/upload-r2-images.mjs';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'luma-r2-images-'));
  await Promise.all(['src/assets/nested', 'public', 'dist/assets', 'node_modules/library'].map(path => mkdir(join(root, path), { recursive: true })));
  await writeFile(join(root, 'src/assets/nested/unused.svg'), '<svg/>');
  await writeFile(join(root, 'public/favicon.svg'), '<svg>icon</svg>');
  await writeFile(join(root, 'dist/favicon.svg'), '<svg>icon</svg>');
  await writeFile(join(root, 'dist/assets/example.jpg'), 'image bytes');
  await writeFile(join(root, 'dist/assets/app.js'), 'not an image');
  await writeFile(join(root, 'node_modules/library/icon.svg'), 'dependency image');
  return root;
}

test('uploads source and built images and verifies public R2 responses', async () => {
  const root = await fixture();
  const objects = new Map();
  try {
    const client = { send: async command => {
      assert.equal(command.input.IfNoneMatch, '*');
      objects.set(command.input.Key, command.input);
    } };
    const fetchImage = async (url, options) => {
      const object = objects.get(url.pathname.slice(1));
      assert.equal(options.headers.Origin, 'https://app.example.com');
      return new Response(object.Body, { headers: { 'access-control-allow-origin': options.headers.Origin } });
    };
    await uploadImages({
      root, release: '0123456789ab-0123456789ab', bucket: 'bucket', client,
      publicBaseUrl: 'https://images.example.com', origins: ['https://app.example.com'], fetchImage,
    });
    const prefix = 'codebase/0123456789ab-0123456789ab/';
    assert.deepEqual([...objects.keys()].sort(), [
      `${prefix}assets/example.jpg`, `${prefix}favicon.svg`,
      `${prefix}source/public/favicon.svg`, `${prefix}source/src/assets/nested/unused.svg`,
    ].sort());
    assert.equal(objects.get(`${prefix}assets/example.jpg`).ContentType, 'image/jpeg');
    assert.equal(objects.get(`${prefix}favicon.svg`).ContentType, 'image/svg+xml');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('fails if public image access does not allow the application origin', async () => {
  const root = await fixture();
  try {
    await assert.rejects(uploadImages({
      root, release: '0123456789ab-0123456789ab', bucket: 'bucket',
      client: { send: async () => {} }, publicBaseUrl: 'https://images.example.com',
      origins: ['https://app.example.com'], fetchImage: async () => new Response('image'),
    }), /R2 CORS does not allow/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
