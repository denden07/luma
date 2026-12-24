import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { invitationCoverGeometry, invitationEntranceAssetPaths, invitationEntranceEffect, invitationEntranceFontRequests, invitationEntranceHeading, invitationSeal, invitationSealFont, lockInvitationScroll, observeInvitationReveal } from '../src/utils/invitationEntrance';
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

test('envelope heading uses its default or the host customization', () => {
  const document = draft();
  assert.equal(invitationEntranceHeading(document), 'You are invited');
  document.sections[0].content.entrance_heading = '  Come celebrate with us  ';
  assert.equal(invitationEntranceHeading(document), 'Come celebrate with us');
  document.sections[0].content.entrance_heading = '   ';
  assert.equal(invitationEntranceHeading(document), 'You are invited');
});

test('envelope celebration defaults to confetti and respects the selected effect', () => {
  const document = draft();
  assert.equal(invitationEntranceEffect(document), 'confetti');
  document.sections[0].content.entrance_effect = 'flowers';
  assert.equal(invitationEntranceEffect(document), 'flowers');
  document.sections[0].content.entrance_effect = 'both';
  assert.equal(invitationEntranceEffect(document), 'both');
  document.sections[0].content.entrance_effect = 'none';
  assert.equal(invitationEntranceEffect(document), 'none');
  document.sections[0].content.entrance_effect = 'invalid';
  assert.equal(invitationEntranceEffect(document), 'confetti');
});

test('opening waits for the cover animation, with cleanup and a timeout fallback', () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalWarn = console.warn;
  const timers = new Map<number, () => void>();
  let nextTimer = 0;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    setTimeout: (callback: () => void) => { timers.set(++nextTimer, callback); return nextTimer; },
    clearTimeout: (id: number) => timers.delete(id),
  } });
  console.warn = () => {};
  const animationEnd = (name: string) => {
    const event = new Event('animationend');
    Object.defineProperty(event, 'animationName', { value: name });
    return event;
  };
  try {
    const card = new EventTarget();
    let completed = 0;
    const stop = observeInvitationReveal(card, () => { completed++; });
    card.dispatchEvent(animationEnd('another-animation'));
    assert.equal(completed, 0);
    card.dispatchEvent(animationEnd('invitation-card-reveal'));
    card.dispatchEvent(animationEnd('invitation-card-reveal'));
    assert.equal(completed, 1);
    assert.equal(timers.size, 0);
    stop();

    observeInvitationReveal(card, () => { completed++; });
    const fallback = timers.values().next().value;
    assert.ok(fallback);
    fallback();
    card.dispatchEvent(animationEnd('invitation-card-reveal'));
    assert.equal(completed, 2);
    assert.equal(timers.size, 0);

    const cancel = observeInvitationReveal(card, () => { completed++; });
    cancel();
    card.dispatchEvent(animationEnd('invitation-card-reveal'));
    assert.equal(completed, 2);
    assert.equal(timers.size, 0);
  } finally {
    console.warn = originalWarn;
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('envelope scroll lock restores existing styles and allows pinch gestures', () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const createStyle = () => {
    const values = new Map<string, { value: string; priority: string }>();
    return {
      getPropertyValue: (property: string) => values.get(property)?.value ?? '',
      getPropertyPriority: (property: string) => values.get(property)?.priority ?? '',
      setProperty: (property: string, value: string, priority = '') => { values.set(property, { value, priority }); },
      removeProperty: (property: string) => { values.delete(property); },
    };
  };
  const htmlStyle = createStyle();
  const bodyStyle = createStyle();
  htmlStyle.setProperty('overflow-x', 'clip', 'important');
  bodyStyle.setProperty('overflow-y', 'scroll');
  const fakeDocument = Object.assign(new EventTarget(), { documentElement: { style: htmlStyle }, body: { style: bodyStyle } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: fakeDocument });
  const touchMove = (count: number) => {
    const event = new Event('touchmove', { cancelable: true });
    Object.defineProperty(event, 'touches', { value: Array(count).fill({}) });
    fakeDocument.dispatchEvent(event);
    return event.defaultPrevented;
  };
  try {
    const unlock = lockInvitationScroll();
    assert.equal(htmlStyle.getPropertyValue('overflow-x'), 'hidden');
    assert.equal(bodyStyle.getPropertyValue('overflow-y'), 'hidden');
    assert.equal(touchMove(1), true);
    assert.equal(touchMove(2), false);
    unlock();
    assert.equal(htmlStyle.getPropertyValue('overflow-x'), 'clip');
    assert.equal(htmlStyle.getPropertyPriority('overflow-x'), 'important');
    assert.equal(htmlStyle.getPropertyValue('overflow-y'), '');
    assert.equal(bodyStyle.getPropertyValue('overflow-y'), 'scroll');
    assert.equal(bodyStyle.getPropertyValue('overflow-x'), '');
    assert.equal(touchMove(1), false);
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('cover fills the envelope without distortion or showing below it', () => {
  for (const [bounds, paper] of [
    [{ width: 375, height: 667, left: 0, top: 0 }, { width: 315, height: 203, left: 30, top: 240 }],
    [{ width: 1365, height: 768, left: 0, top: 0 }, { width: 560, height: 361, left: 402, top: 230 }],
  ]) {
    const geometry = invitationCoverGeometry(bounds, paper);
    assert.equal(bounds.width * geometry.scale, paper.width);
    assert.ok(geometry.startY + (bounds.height - geometry.startInset) * geometry.scale <= paper.height - 2 + .001);
    assert.ok(geometry.raisedY + (bounds.height - geometry.raisedInset) * geometry.scale <= paper.height - 2 + .001);
    assert.ok(geometry.raisedInset <= geometry.startInset);
    assert.equal(geometry.endX, bounds.left - paper.left);
    assert.equal(geometry.endY, bounds.top - paper.top);
  }
});

test('envelope renders the same visible cover and typography as the invitation', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { InvitationCoverPreview, default: InvitationDocument } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationDocument.tsx');
    const document = draft();
    document.sections[0].content.date = 'June 2, 2030';
    document.sections[0].content.message = 'Please join us';
    document.sections[0].content.cover_position = 'top';
    document.sections[0].content.typography = { custom: true, heading_font: 'cursive', detail_font: 'classic', heading_size: 120, detail_size: 90 };
    const cover = renderToStaticMarkup(createElement(InvitationCoverPreview, { document, eventName: 'Fallback' }));
    const invitation = renderToStaticMarkup(createElement(InvitationDocument, { document, eventName: 'Fallback' }));
    for (const value of ['Avery &amp; Jordan', 'June 2, 2030', 'Please join us', '/cover.jpg', 'object-position:top', 'data-heading-font="cursive"']) {
      assert.ok(cover.includes(value), `cover missing ${value}`);
      assert.ok(invitation.includes(value), `invitation missing ${value}`);
    }
    assert.doesNotMatch(cover, / id="/);
    assert.match(cover, /tabindex="-1"/);
    document.sections[0].visible = false;
    const hidden = renderToStaticMarkup(createElement(InvitationCoverPreview, { document, eventName: 'Fallback' }));
    assert.doesNotMatch(hidden, /Avery|cover\.jpg|Please join us/);
  } finally {
    await server.close();
  }
});

test('opening celebration renders the selected dense effect or nothing', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { InvitationCelebration, InvitationSeal } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationEntrance.tsx');
    const render = (effect: string) => renderToStaticMarkup(createElement(InvitationCelebration, { effect }));
    assert.equal(render('none'), '');
    const flowers = render('flowers');
    assert.match(flowers, /is-flowers/);
    assert.equal((flowers.match(/✿/g) ?? []).length, 72);
    const confetti = render('confetti');
    assert.doesNotMatch(confetti, /is-flowers|✿/);
    assert.equal((confetti.match(/--confetti-x:/g) ?? []).length, 72);
    const both = render('both');
    assert.equal((both.match(/✿/g) ?? []).length, 36);
    assert.equal((both.match(/--confetti-x:/g) ?? []).length, 72);
    const seal = renderToStaticMarkup(createElement(InvitationSeal, { text: 'A & J', imagePath: '', font: 'elegant-script' }));
    assert.match(seal, /data-font="elegant-script"/);
  } finally {
    await server.close();
  }
});

test('invitation loading screen includes the Made Together logo and refresh guidance', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { InvitationLoading } = await server.ssrLoadModule('/src/screens/websiteBuilder/InvitationEntrance.tsx');
    const loading = renderToStaticMarkup(createElement(InvitationLoading));
    assert.match(loading, /class="invitation-loading"/);
    assert.doesNotMatch(loading, /invitation-entrance-theme-/);
    assert.match(loading, /role="status"/);
    assert.match(loading, /madetogetherlogo-transparent\.png/);
    assert.match(loading, /alt="Made Together"/);
    assert.match(loading, /If the invitation doesn&#x27;t load properly, please refresh the page\./);
  } finally {
    await server.close();
  }
});

test('monogram font defaults to editorial and preloads selected scripts', () => {
  const document = draft();
  assert.equal(invitationSealFont(document), 'editorial');
  document.sections[0].content.seal_font = 'elegant-script';
  assert.equal(invitationSealFont(document), 'elegant-script');
  assert.ok(invitationEntranceFontRequests(document).some(font => font.includes('Great Vibes')));
  document.sections[0].content.seal_font = 'invalid';
  assert.equal(invitationSealFont(document), 'editorial');
});

test('preloads selected visible cover, seal, story and gallery images', () => {
  const document = draft();
  assert.deepEqual(invitationEntranceAssetPaths(document, ''), [
    '/seal.jpg', '/cover.jpg', '/story.jpg',
    '/gallery-0.jpg', '/gallery-1.jpg', '/gallery-2.jpg',
    '/gallery-3.jpg', '/gallery-4.jpg', '/gallery-5.jpg',
  ]);
  document.sections[2].content.layout = 'heart';
  assert.equal(invitationEntranceAssetPaths(document, '').filter(path => path.startsWith('/gallery-')).length, 8);
  document.sections[0].content.seal_mode = 'text';
  document.sections[0].visible = false;
  document.sections[1].visible = false;
  assert.deepEqual(invitationEntranceAssetPaths(document, ''), Array.from({ length: 8 }, (_, i) => `/gallery-${i}.jpg`));
});

test('preloads the background when a visible section uses it', () => {
  const document = draft();
  document.theme.background_photo_path = '/background.jpg';
  document.sections[1].content.transparent_background = true;
  assert.ok(invitationEntranceAssetPaths(document, '').includes('/background.jpg'));
  document.sections[1].visible = false;
  assert.ok(!invitationEntranceAssetPaths(document, '').includes('/background.jpg'));
});

test('uses the cover as a background only when none was explicitly selected', () => {
  const document = draft();
  document.sections[0].visible = false;
  document.sections[1].content.transparent_background = true;
  document.sections[1].content.photo_paths = [];
  assert.ok(invitationEntranceAssetPaths(document, '').includes('/cover.jpg'));
  document.theme.background_photo_path = '';
  assert.ok(!invitationEntranceAssetPaths(document, '').includes('/cover.jpg'));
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
  let releaseSlow: (() => void) | undefined;
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(value: string) {
      if (value === 'slow') releaseSlow = () => this.onload?.();
      else queueMicrotask(() => value === 'bad' ? this.onerror?.() : this.onload?.());
    }
    decode() { return Promise.resolve(); }
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { setTimeout, clearTimeout } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { fonts: null } });
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  try {
    assert.equal(await preloadInvitationAssets(['good'], [], new AbortController().signal), 'ready');
    assert.equal(await preloadInvitationAssets(['bad'], [], new AbortController().signal), 'incomplete');
    let settled = false;
    const waiting = preloadInvitationAssets(['good', 'slow'], [], new AbortController().signal).then(status => { settled = true; return status; });
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(settled, false);
    releaseSlow?.();
    assert.equal(await waiting, 'ready');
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
