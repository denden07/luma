import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { getPhotoUrl } from '../../services/dataService';
import type { WebsiteTemplateId } from '../../services/websiteService';
import './InvitationEntrance.css';

export const InvitationSeal = ({ text, imagePath }: { text: string; imagePath: string }) => {
  const [failedPath, setFailedPath] = useState('');
  const showImage = Boolean(imagePath) && failedPath !== imagePath;
  return <span className="invitation-seal">
    {showImage ? <img src={getPhotoUrl(imagePath)} alt="" onError={() => setFailedPath(imagePath)} /> : <span>{text}{imagePath && <small>Image unavailable</small>}</span>}
  </span>;
};

export const InvitationLoading = ({ theme }: { theme?: WebsiteTemplateId }) => (
  <main className={`invitation-loading invitation-entrance-theme-${theme || 'garden'}`} role="status" aria-live="polite">
    <span className="invitation-loading-mark" aria-hidden="true">✦</span>
    <p>Preparing your invitation</p>
    <span className="invitation-loading-spinner" aria-hidden="true" />
  </main>
);

type ConfettiStyle = CSSProperties & { '--confetti-x': string; '--confetti-y': string; '--confetti-rotate': string; '--confetti-delay': string };

export const InvitationEntrance = ({ theme, text, imagePath, card, assetWarning, onOpen, preview = false }: {
  theme: WebsiteTemplateId;
  text: string;
  imagePath: string;
  card: { names: string; date: string; message: string };
  assetWarning: boolean;
  onOpen: () => void;
  preview?: boolean;
}) => {
  const [opening, setOpening] = useState(false);
  const timer = useRef<number | null>(null);
  const warningId = useId();
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);

  const open = () => {
    if (opening) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onOpen();
      return;
    }
    setOpening(true);
    timer.current = window.setTimeout(onOpen, 2400);
  };

  const Container = preview ? 'div' : 'main';
  return <Container className={`invitation-entrance invitation-entrance-theme-${theme} ${opening ? 'is-opening' : ''} ${preview ? 'is-preview' : ''}`}>
    <button className="invitation-envelope-button" type="button" onClick={open} aria-label="Open invitation" aria-describedby={assetWarning ? warningId : undefined} autoFocus>
      <span className="invitation-envelope" aria-hidden="true">
        <span className="invitation-envelope-back" />
        <span className="invitation-envelope-card">
          <span className="invitation-card-kicker">An invitation</span>
          {card.names && <span className="invitation-card-names">{card.names}</span>}
          {card.date && <span className="invitation-card-date">{card.date}</span>}
          {card.message && <span className="invitation-card-message">{card.message}</span>}
        </span>
        <span className="invitation-envelope-pocket" />
        <span className="invitation-envelope-flap" />
        <span className="invitation-envelope-seal"><InvitationSeal text={text} imagePath={imagePath} /></span>
      </span>
      <span className="invitation-envelope-prompt">Tap anywhere to open</span>
      {assetWarning && <span id={warningId} className="invitation-envelope-warning">Some invitation assets could not be loaded. You can still open the invitation.</span>}
    </button>
    {opening && <span className="invitation-confetti" aria-hidden="true">
      {Array.from({ length: 22 }, (_, index) => {
        const style: ConfettiStyle = {
          '--confetti-x': `${(index % 11 - 5) * 8}vw`,
          '--confetti-y': `${22 + (index * 17) % 46}vh`,
          '--confetti-rotate': `${index * 63 - 360}deg`,
          '--confetti-delay': `${(index % 5) * 35}ms`,
        };
        return <span key={index} style={style} />;
      })}
    </span>}
  </Container>;
};
