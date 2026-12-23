import assert from 'node:assert/strict';
import { test } from 'node:test';
import { observeInvitationScroll } from '../src/utils/invitationScrollCelebration';
import { observeMediaQuery } from '../src/utils/mediaQuery';

test('media query listeners support the legacy mobile browser API and cleanup', () => {
  const target = new EventTarget();
  const legacyQuery = {
    addListener: (listener: EventListener) => target.addEventListener('change', listener),
    removeListener: (listener: EventListener) => target.removeEventListener('change', listener),
  } as unknown as MediaQueryList;
  let changes = 0;
  const stop = observeMediaQuery(legacyQuery, () => { changes++; });
  target.dispatchEvent(new Event('change'));
  stop();
  target.dispatchEvent(new Event('change'));
  assert.equal(changes, 1);
});

test('scrolling anywhere triggers throttled celebrations and respects visibility and motion', () => {
  const preference = Object.assign(new EventTarget(), { matches: false });
  const body = Object.assign(new EventTarget(), { scrollTop: 1500 });
  const fakeDocument = { body, documentElement: { scrollTop: 0 }, visibilityState: 'visible' };
  const fakeWindow = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => preference });
  let now = 0;
  const originals = new Map(['window', 'document', 'performance'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: fakeDocument });
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
  let bursts = 0;
  let cleared = 0;
  const stop = observeInvitationScroll(() => { bursts++; }, () => { cleared++; });
  const scroll = (position: number) => {
    body.scrollTop = position;
    body.dispatchEvent(new Event('scroll'));
  };
  try {
    scroll(1700);
    assert.equal(bursts, 1, 'scrolling down in the middle needs no preceding input');
    now = 100;
    scroll(1800);
    assert.equal(bursts, 1, 'continuous scrolling is throttled');
    now = 1000;
    scroll(1200);
    assert.equal(bursts, 2, 'scrolling up triggers a new burst');
    now = 2000;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 2, 'an unchanged position does not trigger a burst');

    preference.matches = true;
    preference.dispatchEvent(new Event('change'));
    scroll(1000);
    assert.equal(cleared, 1);
    assert.equal(bursts, 2, 'reduced motion disables bursts');
    preference.matches = false;
    fakeDocument.visibilityState = 'hidden';
    now = 3000;
    scroll(900);
    assert.equal(bursts, 2, 'hidden documents do not celebrate');
    fakeDocument.visibilityState = 'visible';
    scroll(800);
    assert.equal(bursts, 3);

    stop();
    now = 4000;
    scroll(700);
    preference.matches = true;
    preference.dispatchEvent(new Event('change'));
    assert.equal(bursts, 3);
    assert.equal(cleared, 1, 'listeners are removed on cleanup');
  } finally {
    stop();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('a preview observes its own scrolling rather than the surrounding page', () => {
  const preference = Object.assign(new EventTarget(), { matches: false });
  const body = Object.assign(new EventTarget(), { scrollTop: 0 });
  const preview = Object.assign(new EventTarget(), { scrollTop: 1000 });
  const fakeWindow = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => preference });
  let now = 0;
  const originals = new Map(['window', 'document', 'performance'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { body, documentElement: { scrollTop: 0 }, visibilityState: 'visible' } });
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
  let bursts = 0;
  const stop = observeInvitationScroll(() => { bursts++; }, () => {}, preview);
  try {
    body.scrollTop = 100;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 0);
    preview.scrollTop = 1100;
    preview.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 1);
    now = 1000;
    preview.scrollTop = 900;
    preview.dispatchEvent(new Event('touchend'));
    assert.equal(bursts, 2, 'touch activity detects scrolling before a delayed scroll event');
    preview.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 2, 'a delayed scroll event does not duplicate the burst');
    stop();
    preview.scrollTop = 800;
    preview.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 2);
  } finally {
    stop();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('touch events detect delayed scroll movement but do not celebrate a tap alone', () => {
  const preference = Object.assign(new EventTarget(), { matches: false });
  const body = Object.assign(new EventTarget(), { scrollTop: 0 });
  const fakeWindow = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => preference });
  let now = 0;
  const originals = new Map(['window', 'document', 'performance'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { body, documentElement: { scrollTop: 0 }, visibilityState: 'visible' } });
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
  let bursts = 0;
  const stop = observeInvitationScroll(() => { bursts++; }, () => {});
  try {
    fakeWindow.dispatchEvent(new Event('touchstart'));
    fakeWindow.dispatchEvent(new Event('touchend'));
    assert.equal(bursts, 0);
    body.scrollTop = 100;
    fakeWindow.dispatchEvent(new Event('touchend'));
    assert.equal(bursts, 1);
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 1);
    now = 1000;
    body.scrollTop = 200;
    fakeWindow.dispatchEvent(new Event('touchstart'));
    assert.equal(bursts, 2, 'pending movement is detected when another swipe starts');
    stop();
    now = 2000;
    body.scrollTop = 300;
    fakeWindow.dispatchEvent(new Event('touchstart'));
    assert.equal(bursts, 2, 'touch listeners are removed on cleanup');
  } finally {
    stop();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
