import { observeMediaQuery } from './mediaQuery';

export const observeInvitationScroll = (onCelebrate: () => void, onReducedMotion: () => void, scrollContainer?: EventTarget & { scrollTop: number }) => {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scrollPosition = () => scrollContainer ? scrollContainer.scrollTop : Math.max(window.scrollY, document.body.scrollTop, document.documentElement.scrollTop);
  const inputTarget: EventTarget = scrollContainer ?? window;
  let lastPosition = scrollPosition();
  let lastBurst = -Infinity;
  const onScroll = () => {
    const position = scrollPosition();
    if (position === lastPosition) return;
    lastPosition = position;
    const now = performance.now();
    if (preference.matches || document.visibilityState === 'hidden' || now - lastBurst < 900) return;
    lastBurst = now;
    onCelebrate();
  };
  const onPreferenceChange = () => {
    if (preference.matches) onReducedMotion();
  };
  // iOS may deliver scroll events after the touch that moved the page.
  inputTarget.addEventListener('touchstart', onScroll, { passive: true });
  inputTarget.addEventListener('touchmove', onScroll, { passive: true });
  inputTarget.addEventListener('touchend', onScroll, { passive: true });
  inputTarget.addEventListener('touchcancel', onScroll, { passive: true });
  if (scrollContainer) {
    scrollContainer.addEventListener('scroll', onScroll, { passive: true });
  } else {
    window.addEventListener('scroll', onScroll, { passive: true });
    document.body.addEventListener('scroll', onScroll, { passive: true });
  }
  const stopObservingPreference = observeMediaQuery(preference, onPreferenceChange);
  return () => {
    inputTarget.removeEventListener('touchstart', onScroll);
    inputTarget.removeEventListener('touchmove', onScroll);
    inputTarget.removeEventListener('touchend', onScroll);
    inputTarget.removeEventListener('touchcancel', onScroll);
    if (scrollContainer) {
      scrollContainer.removeEventListener('scroll', onScroll);
    } else {
      window.removeEventListener('scroll', onScroll);
      document.body.removeEventListener('scroll', onScroll);
    }
    stopObservingPreference();
  };
};
