import { observeMediaQuery } from './mediaQuery';

export const observeInvitationScroll = (onCelebrate: () => void, onReducedMotion: () => void, scrollContainer?: EventTarget & { scrollTop: number }) => {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scrollPosition = () => scrollContainer ? scrollContainer.scrollTop : Math.max(window.scrollY, document.body.scrollTop, document.documentElement.scrollTop);
  const inputTarget: EventTarget = scrollContainer ?? window;
  let lastPosition = scrollPosition();
  let lastInput = -Infinity;
  let lastTouchActivity = -Infinity;
  let lastBurst = -Infinity;
  let pointerScrolling = false;
  let touchMoved = false;
  const noteInput = () => {
    lastInput = performance.now();
    lastTouchActivity = -Infinity;
    touchMoved = false;
  };
  const onTouchStart = () => {
    onScroll();
    lastInput = -Infinity;
    lastTouchActivity = -Infinity;
    touchMoved = false;
    pointerScrolling = false;
  };
  const onTouchMove = () => {
    touchMoved = true;
    lastTouchActivity = performance.now();
    onScroll();
  };
  const onTouchEnd = () => {
    if (touchMoved) {
      lastTouchActivity = performance.now();
      onScroll();
    }
    touchMoved = false;
  };
  const onPointerDown = (event: Event) => {
    if ('pointerType' in event && event.pointerType === 'touch') return;
    pointerScrolling = scrollContainer
      ? event.target === scrollContainer
      : event.target === document.body || event.target === document.documentElement;
    if (pointerScrolling) noteInput();
  };
  const onPointerMove = (event: Event) => {
    if ('pointerType' in event && event.pointerType === 'touch') return;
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
    // Keep recognizing touch momentum until scrolling pauses, even after touchmove stops.
    const touchMomentum = now - lastTouchActivity <= 2500;
    if (touchMomentum) lastTouchActivity = now;
    if (preference.matches || document.visibilityState === 'hidden' || (!touchMomentum && now - lastInput > 700) || now - lastBurst < 900) return;
    lastBurst = now;
    onCelebrate();
  };
  const onPreferenceChange = () => {
    if (preference.matches) onReducedMotion();
  };
  inputTarget.addEventListener('wheel', noteInput, { passive: true });
  inputTarget.addEventListener('touchstart', onTouchStart, { passive: true });
  inputTarget.addEventListener('touchmove', onTouchMove, { passive: true });
  inputTarget.addEventListener('touchend', onTouchEnd, { passive: true });
  inputTarget.addEventListener('touchcancel', onTouchEnd, { passive: true });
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
    inputTarget.removeEventListener('touchstart', onTouchStart);
    inputTarget.removeEventListener('touchmove', onTouchMove);
    inputTarget.removeEventListener('touchend', onTouchEnd);
    inputTarget.removeEventListener('touchcancel', onTouchEnd);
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
