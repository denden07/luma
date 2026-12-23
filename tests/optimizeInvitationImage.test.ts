import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ImageOptimizationError, optimizeInvitationImage } from '../src/utils/optimizeInvitationImage';

test('resizes and compresses images before upload while preserving transparency-capable formats', async () => {
  const originals = new Map(['Image', 'document'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const dimensions: number[][] = [];
  let revoked = false;
  class FakeImage {
    naturalWidth = 4000;
    naturalHeight = 3000;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: () => dimensions.push([canvas.width, canvas.height]) }),
    toBlob: (callback: (blob: Blob) => void, type: string) => {
      const size = dimensions.length === 1 ? 3 * 1024 * 1024 : 1024;
      callback(new Blob([new Uint8Array(size)], { type }));
    },
  };
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => canvas } });
  URL.createObjectURL = () => 'blob:test';
  URL.revokeObjectURL = () => { revoked = true; };
  try {
    const file = new File([new Uint8Array(4 * 1024 * 1024)], 'seal.png', { type: 'image/png', lastModified: 1 });
    const result = await optimizeInvitationImage(file);
    assert.deepEqual(dimensions, [[2048, 1536], [1536, 1152]]);
    assert.equal(result.type, 'image/webp');
    assert.equal(result.name, 'seal.webp');
    assert.equal(result.lastModified, 1);
    assert.ok(result.size <= 2 * 1024 * 1024);
    assert.equal(revoked, true);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('rejects unsupported images before upload', async () => {
  await assert.rejects(
    optimizeInvitationImage(new File(['not an image'], 'file.txt', { type: 'text/plain' })),
    ImageOptimizationError,
  );
});

test('reports encoding failures and releases the image URL', async () => {
  const originals = new Map(['Image', 'document'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  let revoked = false;
  class FakeImage {
    naturalWidth = 100;
    naturalHeight = 100;
    onload: (() => void) | null = null;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({
    getContext: () => ({ drawImage: () => {} }),
    toBlob: (callback: (blob: Blob | null) => void) => callback(null),
  }) } });
  URL.createObjectURL = () => 'blob:test';
  URL.revokeObjectURL = () => { revoked = true; };
  try {
    await assert.rejects(optimizeInvitationImage(new File(['image'], 'photo.jpg', { type: 'image/jpeg' })), ImageOptimizationError);
    assert.equal(revoked, true);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
