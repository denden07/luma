import { useState, type ReactNode } from 'react';
import { copyTextToClipboard } from '../utils/clipboard';
import { androidBrowserIntent, isMessengerBrowser } from '../utils/messengerBrowser';
import './MessengerBrowserGate.css';

export default function MessengerBrowserGate({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  const userAgent = navigator.userAgent;
  if (!isMessengerBrowser(userAgent)) return children;

  const isAndroid = /Android/i.test(userAgent);
  const copyLink = async () => {
    try {
      await copyTextToClipboard(window.location.href);
      setMessage('Link copied. Paste it into your browser.');
    } catch (error) {
      console.error('Could not copy browser link:', error);
      setMessage('Could not copy the link. Use the Messenger menu to open it in your browser.');
    }
  };

  return <main className="messenger-browser-gate">
    <div>
      <p className="messenger-browser-brand">made together</p>
      <h1>Open in your browser</h1>
      <p>For the best experience, open this link outside Messenger.</p>
      <p>Tap the menu <strong>•••</strong> in Messenger, then choose <strong>Open in browser</strong>{isAndroid ? '.' : ' or Open in Safari.'}</p>
      {isAndroid && <a className="messenger-browser-primary" href={androidBrowserIntent(window.location.href)}>Open in browser</a>}
      <button type="button" onClick={copyLink}>Copy link instead</button>
      <p role="status">{message}</p>
    </div>
  </main>;
}
