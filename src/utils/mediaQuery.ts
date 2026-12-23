export const observeMediaQuery = (query: MediaQueryList, onChange: () => void): (() => void) => {
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }
  query.addListener(onChange);
  return () => query.removeListener(onChange);
};
