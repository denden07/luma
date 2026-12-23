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
  const originals = new Map(['window', 'document', 'performance', 'HTMLElement'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { body, documentElement: { scrollTop: 0 }, visibilityState: 'visible' } });
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => 0 } });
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
    stop();
    preview.scrollTop = 200;
    preview.dispatchEvent(new Event('scroll'));
    assert.equal(bursts, 1);
  } finally {
    stop();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
