import assert from 'node:assert/strict';
import { test } from 'node:test';
import { invitationEntranceAssetPaths, invitationEntranceFontRequests, invitationEnvelopeContent, invitationSeal } from '../src/utils/invitationEntrance';
import { preloadInvitationAssets } from '../src/utils/preloadInvitationAssets';
import type { WebsiteDocument } from '../src/services/websiteService';

const draft = (): WebsiteDocument => ({
  schema_version: 1,
  template_id: 'garden',
  theme: { palette_id: 'garden', font_pair_id: 'editorial' },
  sections: [
    { id: 'hero', type: 'hero', visible: true, content: { couple_names: 'Avery & Jordan', cover_photo_path: '/cover.jpg', seal_mode: 'image', seal_image_path: '/seal.jpg' } },
    { id: 'story', type: 'story', visible: true, content: { photo_paths: ['/story.jpg', '/cover.jpg', '/ignored.jpg'] } },
    { id: 'gallery', type: 'gallery', visible: true, content: { layout: 'grid', photo_paths: Array.from({ length: 8 }, (_, i) => `/gallery-${i}.jpg`) } },
    { id: 'hidden', type: 'story', visible: false, content: { photo_paths: ['/hidden.jpg'] } },
  ],
});

test('seal defaults to initials and retains custom letters and selected images', () => {
  const document = draft();
  assert.deepEqual(invitationSeal(document, 'Fallback'), { text: 'A & J', imagePath: '/seal.jpg' });
  document.sections[0].content.seal_text = 'A + J';
  document.sections[0].content.seal_mode = 'text';
  assert.deepEqual(invitationSeal(document, 'Fallback'), { text: 'A + J', imagePath: '' });
  document.sections[0].content.couple_names = '';
  document.sections[0].content.seal_text = '';
  assert.equal(invitationSeal(document, 'Alex Smith').text, 'A & S');
});

test('envelope card shows visible cover details and does not expose a hidden cover', () => {
  const document = draft();
  document.sections[0].content.date = 'June 2, 2030';
  document.sections[0].content.message = 'Please join us';
  assert.deepEqual(invitationEnvelopeContent(document, 'Fallback'), { names: 'Avery & Jordan', date: 'June 2, 2030', message: 'Please join us' });
  document.sections[0].content.couple_names = '  ';
  assert.equal(invitationEnvelopeContent(document, 'Fallback').names, 'Fallback');
  document.sections[0].visible = false;
  assert.deepEqual(invitationEnvelopeContent(document, 'Fallback'), { names: '', date: '', message: '' });
});

test('preloads only selected, visible invitation photos and the active seal', () => {
  const document = draft();
  assert.deepEqual(invitationEntranceAssetPaths(document, ''), [
    '/seal.jpg', '/cover.jpg', '/story.jpg',
    '/gallery-0.jpg', '/gallery-1.jpg', '/gallery-2.jpg',
    '/gallery-3.jpg', '/gallery-4.jpg', '/gallery-5.jpg',
  ]);
  document.sections[0].content.seal_mode = 'text';
  document.sections[0].visible = false;
  assert.ok(!invitationEntranceAssetPaths(document, '').includes('/seal.jpg'));
  assert.ok(invitationEntranceAssetPaths(document, '').includes('/cover.jpg'));
});

test('preloads selected custom fonts without requesting unused scripts', () => {
  const document = draft();
  assert.ok(!invitationEntranceFontRequests(document).some(font => font.includes('Great Vibes')));
  document.sections[1].content.typography = { custom: true, heading_font: 'elegant-script' };
  assert.ok(invitationEntranceFontRequests(document).some(font => font.includes('Great Vibes')));
  document.sections[1].visible = false;
  assert.ok(!invitationEntranceFontRequests(document).some(font => font.includes('Great Vibes')));
});

test('asset preloading reports success, failure, timeout and cancellation', async () => {
  const originals = ['window', 'document', 'Image'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(value: string) {
      if (value !== 'slow') queueMicrotask(() => value === 'bad' ? this.onerror?.() : this.onload?.());
    }
    decode() { return Promise.resolve(); }
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { setTimeout, clearTimeout } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { fonts: null } });
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  try {
    assert.equal(await preloadInvitationAssets(['good'], [], new AbortController().signal), 'ready');
    assert.equal(await preloadInvitationAssets(['bad'], [], new AbortController().signal), 'incomplete');
    assert.equal(await preloadInvitationAssets(['slow'], [], new AbortController().signal, 10), 'incomplete');
    const controller = new AbortController();
    const pending = preloadInvitationAssets(['slow'], [], controller.signal);
    controller.abort();
    assert.equal(await pending, 'cancelled');
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { fonts: { load: async () => [], ready: Promise.resolve() } } });
    assert.equal(await preloadInvitationAssets([], ['missing'], new AbortController().signal), 'incomplete');
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { fonts: { load: async () => [{}], ready: Promise.reject(new Error('font failed')) } } });
    assert.equal(await preloadInvitationAssets([], ['failed'], new AbortController().signal), 'incomplete');
  } finally {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
