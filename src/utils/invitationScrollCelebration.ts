export const observeInvitationScroll = (onCelebrate: () => void, onReducedMotion: () => void) => {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scrollPosition = () => Math.max(window.scrollY, document.body.scrollTop, document.documentElement.scrollTop);
  let lastPosition = scrollPosition();
  let lastInput = -Infinity;
  let lastBurst = -Infinity;
  let pointerScrolling = false;
  const noteInput = () => { lastInput = performance.now(); };
  const onPointerDown = (event: PointerEvent) => {
    pointerScrolling = event.target === document.body || event.target === document.documentElement;
    if (pointerScrolling) noteInput();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (pointerScrolling && event.buttons) noteInput();
  };
  const onPointerEnd = () => { pointerScrolling = false; };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName))) return;
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End'].includes(event.key)) noteInput();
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
  window.addEventListener('wheel', noteInput, { passive: true });
  window.addEventListener('touchmove', noteInput, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerEnd);
  window.addEventListener('pointercancel', onPointerEnd);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('scroll', onScroll, { passive: true });
  document.body.addEventListener('scroll', onScroll, { passive: true });
  preference.addEventListener('change', onPreferenceChange);
  return () => {
    window.removeEventListener('wheel', noteInput);
    window.removeEventListener('touchmove', noteInput);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerEnd);
    window.removeEventListener('pointercancel', onPointerEnd);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('scroll', onScroll);
    document.body.removeEventListener('scroll', onScroll);
    preference.removeEventListener('change', onPreferenceChange);
  };
};
