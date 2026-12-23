import { observeMediaQuery } from './mediaQuery';

export const observeInvitationScroll = (onCelebrate: () => void, onReducedMotion: () => void, scrollContainer?: EventTarget & { scrollTop: number }) => {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scrollPosition = () => scrollContainer ? scrollContainer.scrollTop : Math.max(window.scrollY, document.body.scrollTop, document.documentElement.scrollTop);
  const inputTarget: EventTarget = scrollContainer ?? window;
  let lastPosition = scrollPosition();
  let lastInput = -Infinity;
  let lastBurst = -Infinity;
  let pointerScrolling = false;
  const noteInput = () => { lastInput = performance.now(); };
  const onPointerDown = (event: Event) => {
    pointerScrolling = scrollContainer
      ? event.target === scrollContainer
      : event.target === document.body || event.target === document.documentElement;
    if (pointerScrolling) noteInput();
  };
  const onPointerMove = (event: Event) => {
    if (pointerScrolling && 'buttons' in event && event.buttons) noteInput();
  };
  const onPointerEnd = () => { pointerScrolling = false; };
  const onKeyDown = (event: Event) => {
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName))) return;
    if ('key' in event && typeof event.key === 'string' && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End'].includes(event.key)) noteInput();
  };
  const onScroll = () => {
    const position = scrollPosition();
    if (position === lastPosition) return;
    lastPosition = position;
    const now = performance.now();
    if (preference.matches || document.visibilityState === 'hidden' || now - lastInput > 700 || now - lastBurst < 900) return;
    lastBurst = now;
    onCelebrate();
  };
  const onPreferenceChange = () => {
    if (preference.matches) onReducedMotion();
  };
  inputTarget.addEventListener('wheel', noteInput, { passive: true });
  inputTarget.addEventListener('touchmove', noteInput, { passive: true });
  inputTarget.addEventListener('pointerdown', onPointerDown, { passive: true });
  inputTarget.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerEnd);
  window.addEventListener('pointercancel', onPointerEnd);
  inputTarget.addEventListener('keydown', onKeyDown);
  if (scrollContainer) {
    scrollContainer.addEventListener('scroll', onScroll, { passive: true });
  } else {
    window.addEventListener('scroll', onScroll, { passive: true });
    document.body.addEventListener('scroll', onScroll, { passive: true });
  }
  const stopObservingPreference = observeMediaQuery(preference, onPreferenceChange);
  return () => {
    inputTarget.removeEventListener('wheel', noteInput);
    inputTarget.removeEventListener('touchmove', noteInput);
    inputTarget.removeEventListener('pointerdown', onPointerDown);
    inputTarget.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerEnd);
    window.removeEventListener('pointercancel', onPointerEnd);
    inputTarget.removeEventListener('keydown', onKeyDown);
    if (scrollContainer) {
      scrollContainer.removeEventListener('scroll', onScroll);
    } else {
      window.removeEventListener('scroll', onScroll);
      document.body.removeEventListener('scroll', onScroll);
    }
    stopObservingPreference();
  };
};
