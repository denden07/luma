export type InvitationAssetStatus = 'ready' | 'incomplete' | 'cancelled';

export const preloadInvitationAssets = async (urls: string[], fonts: string[], signal: AbortSignal, timeoutMs = 12000): Promise<InvitationAssetStatus> => {
  if (signal.aborted) return 'cancelled';
  const images: HTMLImageElement[] = [];
  const imageLoads = urls.map(url => new Promise<boolean>(resolve => {
    const image = new Image();
    images.push(image);
    image.onload = () => {
      if (typeof image.decode === 'function') image.decode().then(() => resolve(true), () => resolve(false));
      else resolve(true);
    };
    image.onerror = () => resolve(false);
    image.src = url;
  }).catch(() => false));
  const fontLoads = document.fonts
    ? Promise.all(fonts.map(font => document.fonts.load(font)))
      .then(faces => document.fonts.ready.then(() => faces.every(face => face.length > 0)))
      .catch(() => false)
    : Promise.resolve(true);
  let timeout = 0;
  let onAbort = () => {};
  const interrupted = new Promise<InvitationAssetStatus>(resolve => {
    timeout = window.setTimeout(() => resolve('incomplete'), timeoutMs);
    onAbort = () => resolve('cancelled');
    signal.addEventListener('abort', onAbort, { once: true });
  });
  const finished = Promise.all([...imageLoads, fontLoads]).then(results => results.every(Boolean) ? 'ready' as const : 'incomplete' as const);
  try {
    return await Promise.race([finished, interrupted]);
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener('abort', onAbort);
    images.forEach(image => { image.onload = null; image.onerror = null; });
  }
};
