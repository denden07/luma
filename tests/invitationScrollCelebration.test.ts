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

test('celebration follows user scrolling, throttles bursts, and respects motion changes', () => {
  const preference = Object.assign(new EventTarget(), { matches: false });
  const body = Object.assign(new EventTarget(), { scrollTop: 0 });
  const documentElement = { scrollTop: 0 };
  const fakeDocument = { body, documentElement, visibilityState: 'visible' };
  const fakeWindow = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => preference });
  let now = 0;
  const originals = new Map(['window', 'document', 'performance', 'HTMLElement'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: fakeDocument });
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
  Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, value: class {} });
  let bursts = 0;
  let cleared = 0;
  const stop = observeInvitationScroll(() => { bursts++; }, () => { cleared++; });
  try {
    body.scrollTop = 100;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 0, 'programmatic scrolling does not trigger a burst');

    fakeWindow.dispatchEvent(new Event('wheel'));
    body.scrollTop = 200;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 1);
    now = 100;
    body.scrollTop = 300;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 1, 'bursts are throttled during continuous scrolling');

    preference.matches = true;
    preference.dispatchEvent(new Event('change'));
    assert.equal(cleared, 1);
    now = 1000;
    fakeWindow.dispatchEvent(new Event('wheel'));
    body.scrollTop = 400;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 1, 'reduced motion disables bursts');

    preference.matches = false;
    now = 2000;
    fakeWindow.dispatchEvent(new Event('touchmove'));
    body.scrollTop = 500;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 2);

    now = 3000;
    const key = new Event('keydown');
    Object.defineProperty(key, 'key', { value: 'PageDown' });
    fakeWindow.dispatchEvent(key);
    body.scrollTop = 600;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 3, 'keyboard scrolling triggers a burst');

    now = 4000;
    fakeWindow.dispatchEvent(new Event('wheel'));
    now = 4800;
    body.scrollTop = 700;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 3, 'old user input does not trigger programmatic scrolling');

    now = 5000;
    const down = new Event('pointerdown');
    Object.defineProperty(down, 'target', { value: body });
    fakeWindow.dispatchEvent(down);
    now = 6000;
    const move = new Event('pointermove');
    Object.defineProperty(move, 'buttons', { value: 1 });
    fakeWindow.dispatchEvent(move);
    body.scrollTop = 800;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 4, 'continued scrollbar dragging remains user input');

    stop();
    now = 7000;
    fakeWindow.dispatchEvent(new Event('wheel'));
    body.scrollTop = 900;
    body.dispatchEvent(new Event('scroll'));
    preference.matches = true;
    preference.dispatchEvent(new Event('change'));
    assert.equal(bursts, 4);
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
  const preview = Object.assign(new EventTarget(), { scrollTop: 0 });
  const fakeWindow = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => preference });
  let now = 0;
  const originals = new Map(['window', 'document', 'performance', 'HTMLElement'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { body, documentElement: { scrollTop: 0 }, visibilityState: 'visible' } });
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
  Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, value: class {} });
  let bursts = 0;
  const stop = observeInvitationScroll(() => { bursts++; }, () => {}, preview);
  try {
    fakeWindow.dispatchEvent(new Event('wheel'));
    body.scrollTop = 100;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 0);
    preview.dispatchEvent(new Event('wheel'));
    preview.scrollTop = 100;
    preview.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 1);
    now = 1000;
    preview.dispatchEvent(new Event('touchstart'));
    preview.dispatchEvent(new Event('touchmove'));
    preview.dispatchEvent(new Event('touchend'));
    now = 2200;
    preview.scrollTop = 200;
    preview.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 2, 'delayed touch momentum is recognized in the preview');
    stop();
    preview.scrollTop = 300;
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

test('touch momentum remains eligible for bursts without making later scrolls user-driven', () => {
  const preference = Object.assign(new EventTarget(), { matches: false });
  const body = Object.assign(new EventTarget(), { scrollTop: 0 });
  const fakeWindow = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => preference });
  let now = 0;
  const originals = new Map(['window', 'document', 'performance', 'HTMLElement'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { body, documentElement: { scrollTop: 0 }, visibilityState: 'visible' } });
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
  Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, value: class {} });
  let bursts = 0;
  const stop = observeInvitationScroll(() => { bursts++; }, () => {});
  const scroll = (position: number) => {
    body.scrollTop = position;
    body.dispatchEvent(new Event('scroll'));
  };
  try {
    fakeWindow.dispatchEvent(new Event('touchstart'));
    fakeWindow.dispatchEvent(new Event('touchmove'));
    now = 1000;
    fakeWindow.dispatchEvent(new Event('touchend'));
    now = 2200;
    scroll(100);
    assert.equal(bursts, 1, 'a delayed scroll following a swipe is recognized');
    now = 2500;
    scroll(200);
    assert.equal(bursts, 1, 'momentum bursts remain throttled');
    now = 4300;
    scroll(300);
    assert.equal(bursts, 2, 'continuing momentum remains eligible after the original touch');
    now = 6801;
    scroll(400);
    assert.equal(bursts, 2, 'the momentum window expires after scrolling stops');

    now = 7000;
    fakeWindow.dispatchEvent(new Event('touchstart'));
    fakeWindow.dispatchEvent(new Event('touchmove'));
    scroll(500);
    assert.equal(bursts, 3);
    now = 8000;
    fakeWindow.dispatchEvent(new Event('touchstart'));
    fakeWindow.dispatchEvent(new Event('touchend'));
    scroll(600);
    assert.equal(bursts, 3, 'a new tap does not attribute programmatic scrolling to the previous swipe');
  } finally {
    stop();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('touch activity detects changed scroll positions before a delayed scroll event', () => {
  const preference = Object.assign(new EventTarget(), { matches: false });
  const body = Object.assign(new EventTarget(), { scrollTop: 0 });
  const fakeWindow = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => preference });
  let now = 0;
  const originals = new Map(['window', 'document', 'performance', 'HTMLElement'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { body, documentElement: { scrollTop: 0 }, visibilityState: 'visible' } });
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
  Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, value: class {} });
  let bursts = 0;
  const stop = observeInvitationScroll(() => { bursts++; }, () => {});
  try {
    fakeWindow.dispatchEvent(new Event('touchmove'));
    body.scrollTop = 100;
    fakeWindow.dispatchEvent(new Event('touchend'));
    assert.equal(bursts, 1, 'a swipe that starts before observation still reports movement at touchend');
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 1, 'the delayed scroll event does not duplicate the burst');

    now = 1000;
    fakeWindow.dispatchEvent(new Event('touchstart'));
    fakeWindow.dispatchEvent(new Event('touchmove'));
    fakeWindow.dispatchEvent(new Event('touchend'));
    body.scrollTop = 200;
    now = 1200;
    fakeWindow.dispatchEvent(new Event('touchstart'));
    assert.equal(bursts, 2, 'movement from the previous swipe is recognized before a new touch resets it');
    fakeWindow.dispatchEvent(new Event('touchend'));
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 2);

    now = 5000;
    fakeWindow.dispatchEvent(new Event('touchstart'));
    fakeWindow.dispatchEvent(new Event('touchend'));
    body.scrollTop = 300;
    body.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 2, 'a tap alone does not make a subsequent scroll user-driven');
  } finally {
    stop();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
