export function isMessengerBrowser(userAgent: string): boolean {
  return /Messenger|FBAN\/Orca|FB_IAB\/MESSENGER/i.test(userAgent);
}

export function androidBrowserIntent(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Unsupported browser link.');
  }
  return `intent://${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}#Intent;scheme=${parsed.protocol.slice(0, -1)};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
}
