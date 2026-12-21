import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { uploadImages } from '../deploy/upload-r2-images.mjs';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'luma-r2-images-'));
  await Promise.all(['src/assets/nested', 'public', 'dist/assets', 'node_modules/library'].map(path => mkdir(join(root, path), { recursive: true })));
  await writeFile(join(root, 'src/assets/nested/unused.svg'), '<svg/>');
  await writeFile(join(root, 'public/favicon.svg'), '<svg>icon</svg>');
  await writeFile(join(root, 'dist/favicon.svg'), '<svg>icon</svg>');
  await writeFile(join(root, 'dist/assets/example-first.jpg'), 'image bytes');
  await writeFile(join(root, 'dist/assets/app.js'), 'not an image');
  await writeFile(join(root, 'node_modules/library/icon.svg'), 'dependency image');
  return root;
}

test('uploads only new or changed images and verifies public R2 responses', async () => {
  const root = await fixture();
  const objects = new Map();
  try {
    const client = { send: async command => {
      if (command instanceof HeadObjectCommand) {
        const object = objects.get(command.input.Key);
        if (!object) throw Object.assign(new Error('missing'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
        return { Metadata: object.Metadata, ContentLength: object.Body.length, ContentType: object.ContentType };
      }
      assert.ok(command instanceof PutObjectCommand);
      assert.equal(command.input.IfNoneMatch, '*');
      objects.set(command.input.Key, command.input);
    } };
    const fetchImage = async (url, options) => {
      const object = objects.get(url.pathname.slice(1));
      assert.equal(options.headers.Origin, 'https://app.example.com');
      return new Response(object.Body, { headers: { 'access-control-allow-origin': options.headers.Origin } });
    };
    const options = {
      root, bucket: 'bucket', client,
      publicBaseUrl: 'https://images.example.com', origins: ['https://app.example.com'], fetchImage,
    };
    assert.deepEqual(await uploadImages(options), { uploaded: 4, reused: 0 });
    const hash = value => createHash('sha256').update(value).digest('hex');
    assert.deepEqual([...objects.keys()].sort(), [
      'codebase/assets/example-first.jpg', `codebase/public/${hash('<svg>icon</svg>')}/favicon.svg`,
      `codebase/source/${hash('<svg>icon</svg>')}/public/favicon.svg`,
      `codebase/source/${hash('<svg/>')}/src/assets/nested/unused.svg`,
    ].sort());
    assert.equal(objects.get('codebase/assets/example-first.jpg').ContentType, 'image/jpeg');
    assert.equal(objects.get(`codebase/public/${hash('<svg>icon</svg>')}/favicon.svg`).ContentType, 'image/svg+xml');
    assert.deepEqual(await uploadImages(options), { uploaded: 0, reused: 4 });

    await writeFile(join(root, 'src/assets/nested/unused.svg'), '<svg>changed</svg>');
    await unlink(join(root, 'dist/assets/example-first.jpg'));
    await writeFile(join(root, 'dist/assets/example-second.jpg'), 'changed image');
    assert.deepEqual(await uploadImages(options), { uploaded: 2, reused: 2 });
    assert.equal(objects.size, 6);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('fails if public image access does not allow the application origin', async () => {
  const root = await fixture();
  try {
    await assert.rejects(uploadImages({
      root, bucket: 'bucket',
      client: { send: async command => {
        if (command instanceof HeadObjectCommand) throw Object.assign(new Error('missing'), { name: 'NotFound' });
      } }, publicBaseUrl: 'https://images.example.com',
      origins: ['https://app.example.com'], fetchImage: async () => new Response('image'),
    }), /R2 CORS does not allow/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('does not overwrite an existing image with conflicting metadata', async () => {
  const root = await fixture();
  try {
    await assert.rejects(uploadImages({
      root, bucket: 'bucket', publicBaseUrl: 'https://images.example.com', origins: ['https://app.example.com'],
      client: { send: async command => {
        assert.ok(command instanceof HeadObjectCommand);
        return { Metadata: { sha256: 'wrong' }, ContentLength: 0, ContentType: 'image/svg+xml' };
      } },
    }), /does not match expected content or metadata/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('does not treat R2 access errors as missing images', async () => {
  const root = await fixture();
  try {
    await assert.rejects(uploadImages({
      root, bucket: 'bucket', publicBaseUrl: 'https://images.example.com', origins: ['https://app.example.com'],
      client: { send: async command => {
        assert.ok(command instanceof HeadObjectCommand);
        throw Object.assign(new Error('access denied'), { name: 'AccessDenied' });
      } },
    }), /access denied/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
