import { useState, type ReactNode } from 'react';
import { copyTextToClipboard } from '../utils/clipboard';
import { androidBrowserIntent, isInAppBrowser } from '../utils/inAppBrowser';
import './InAppBrowserGate.css';

export default function InAppBrowserGate({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  const [continueHere, setContinueHere] = useState(false);
  const userAgent = navigator.userAgent;
  if (continueHere || !isInAppBrowser(userAgent)) return children;

  const isAndroid = /Android/i.test(userAgent);
  const copyLink = async () => {
    try {
      await copyTextToClipboard(window.location.href);
      setMessage('Link copied. Paste it into your browser.');
    } catch (error) {
      console.error('Could not copy browser link:', error);
      setMessage('Could not copy the link. Select it below and copy it manually.');
    }
  };

  return <main className="in-app-browser-gate">
    <div>
      <p className="in-app-browser-brand">made together</p>
      <h1>Open in your browser</h1>
      <p>For the best experience, open this link outside your app. In-app browsers may not support the camera.</p>
      <p>Tap your app's menu <strong>•••</strong>, then choose <strong>Open in browser</strong>{isAndroid ? '.' : ' or Open in Safari.'}</p>
      {isAndroid && <a className="in-app-browser-primary" href={androidBrowserIntent(window.location.href)}>Open in browser</a>}
      <button type="button" onClick={copyLink}>Copy link instead</button>
      <p role="status">{message}</p>
      <label htmlFor="browser-link">Or copy this link manually</label>
      <input id="browser-link" value={window.location.href} readOnly onFocus={event => event.currentTarget.select()} />
      <button type="button" className="in-app-browser-continue" onClick={() => setContinueHere(true)}>Continue here anyway</button>
    </div>
  </main>;
}
