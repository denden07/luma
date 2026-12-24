export function isInAppBrowser(userAgent: string): boolean {
  if (/Messenger|FBAN\/|FBAV\/|FB_IAB|Instagram|Barcelona|TikTok|musical_ly|BytedanceWebview|Snapchat|Twitter|LinkedInApp|Pinterest|Discord|MicroMessenger|WhatsApp|Telegram|Line\/|GSA\//i.test(userAgent)) return true;

  const isAndroid = /Android/i.test(userAgent);
  if (isAndroid && /;\s*wv[;)]/i.test(userAgent)) return true;
  if (isAndroid && /Version\/4\.0\b.*Chrome\//i.test(userAgent) && !/SamsungBrowser|OPR\/|EdgA\/|Firefox\/|DuckDuckGo|Vivaldi|UCBrowser|YaBrowser/i.test(userAgent)) return true;

  return /iPhone|iPad|iPod/i.test(userAgent) && /AppleWebKit/i.test(userAgent) &&
    !/Safari\/|CriOS\/|FxiOS\/|EdgiOS\/|OPiOS\//i.test(userAgent);
}

export function androidBrowserIntent(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Unsupported browser link.');
  }
  return `intent://${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}#Intent;scheme=${parsed.protocol.slice(0, -1)};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
}
