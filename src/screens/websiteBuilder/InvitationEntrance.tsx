import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import brandIcon from '../../assets/images/ico.png';
import { getPhotoUrl } from '../../services/dataService';
import type { WebsiteDocument, WebsiteTemplateId } from '../../services/websiteService';
import { invitationCoverGeometry, invitationEntranceEffect, invitationEntranceHeading, invitationSealFont, lockInvitationScroll, observeInvitationReveal } from '../../utils/invitationEntrance';
import { observeMediaQuery } from '../../utils/mediaQuery';
import type { InvitationEntranceEffect } from '../../utils/invitationEntrance';
import type { InvitationFont } from '../../utils/invitationTypography';
import { InvitationCoverPreview } from './InvitationDocument';
import './InvitationEntrance.css';

export const InvitationSeal = ({ text, imagePath, font }: { text: string; imagePath: string; font: InvitationFont }) => {
  const [failedPath, setFailedPath] = useState('');
  const sealRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const showImage = Boolean(imagePath) && failedPath !== imagePath;
  useLayoutEffect(() => {
    const seal = sealRef.current;
    const label = textRef.current;
    if (!seal || !label) return;
    const fit = () => {
      label.style.removeProperty('font-size');
      const style = getComputedStyle(seal);
      const available = seal.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2;
      const width = label.scrollWidth;
      if (available > 0 && width > available) label.style.fontSize = `${parseFloat(getComputedStyle(label).fontSize) * available / width}px`;
    };
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(seal);
    window.addEventListener('resize', fit);
    document.fonts?.addEventListener('loadingdone', fit);
    return () => { observer?.disconnect(); window.removeEventListener('resize', fit); document.fonts?.removeEventListener('loadingdone', fit); };
  }, [text, showImage, font]);
  return <span ref={sealRef} className="invitation-seal">
    {showImage ? <img src={getPhotoUrl(imagePath)} alt="" onError={() => setFailedPath(imagePath)} /> : <span className="invitation-seal-copy"><span ref={textRef} className="invitation-seal-text" data-font={font}>{text}</span>{imagePath && <small>Image unavailable</small>}</span>}
  </span>;
};

export const InvitationLoading = ({ theme }: { theme?: WebsiteTemplateId }) => (
  <main className={`invitation-loading invitation-entrance-theme-${theme || 'garden'}`} role="status" aria-live="polite">
    <img className="invitation-loading-mark" src={brandIcon} alt="" width="100" height="82" />
    <span className="invitation-loading-brand">madeTogether</span>
    <p className="invitation-loading-title">Preparing your invitation</p>
    <span className="invitation-loading-spinner" aria-hidden="true" />
    <p className="invitation-loading-help">If the invitation doesn't load properly, please refresh the page.</p>
  </main>
);

type ConfettiStyle = CSSProperties & { '--confetti-x': string; '--confetti-y': string; '--confetti-rotate': string; '--confetti-delay': string };

export const InvitationCelebration = ({ effect }: { effect: InvitationEntranceEffect }) => {
  if (effect === 'none') return null;
  return <span className={`invitation-confetti ${effect === 'flowers' ? 'is-flowers' : ''}`} aria-hidden="true">
    {Array.from({ length: 72 }, (_, index) => {
      const flower = effect === 'flowers' || (effect === 'both' && index % 2 === 0);
      const style: ConfettiStyle = {
        '--confetti-x': `${2 + (index * 37) % 96}%`,
        '--confetti-y': `${70 + (index * 17) % 45}%`,
        '--confetti-rotate': `${index * 63 - 360}deg`,
        '--confetti-delay': `${(index % 12) * 35}ms`,
      };
      return <span key={index} className={flower ? 'opening-flower' : undefined} style={style}>{flower ? '✿' : ''}</span>;
    })}
  </span>;
};

export const InvitationEntrance = ({ document, eventName, text, imagePath, assetWarning, onOpen, onStart, preview = false }: {
  document: WebsiteDocument;
  eventName: string;
  text: string;
  imagePath: string;
  assetWarning: boolean;
  onOpen: () => void;
  onStart?: () => void;
  preview?: boolean;
}) => {
  const [opening, setOpening] = useState(false);
  const [hovering, setHovering] = useState(false);
  const started = useRef(false);
  const completed = useRef(false);
  const sceneRef = useRef<HTMLDivElement>(null);
  const envelopeRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const warningId = useId();
  const headingId = useId();
  const heading = invitationEntranceHeading(document);
  const effect = invitationEntranceEffect(document);
  const words = heading.split(/\s+/);
  const finishOpening = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    onOpen();
  }, [onOpen]);
  useLayoutEffect(() => {
    if (!preview) return lockInvitationScroll();
  }, [preview]);
  useEffect(() => {
    if (!opening || !cardRef.current) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (preference.matches) {
      finishOpening();
      return;
    }
    const stopReveal = observeInvitationReveal(cardRef.current, finishOpening);
    const stopPreference = observeMediaQuery(preference, () => { if (preference.matches) finishOpening(); });
    return () => { stopReveal(); stopPreference(); };
  }, [opening, finishOpening]);
  useLayoutEffect(() => {
    const scene = sceneRef.current;
    const envelope = envelopeRef.current;
    if (!scene || !envelope) return;
    const measure = () => {
      const bounds = scene.getBoundingClientRect();
      const paper = envelope.getBoundingClientRect();
      if (!bounds.width || !bounds.height || !paper.width || !paper.height) return;
      const sceneStyle = getComputedStyle(scene);
      const paperStyle = getComputedStyle(envelope);
      const width = parseFloat(sceneStyle.width);
      const height = parseFloat(sceneStyle.height);
      const paperWidth = parseFloat(paperStyle.width);
      const paperHeight = parseFloat(paperStyle.height);
      if (!width || !height || !paperWidth || !paperHeight) return;
      const geometry = invitationCoverGeometry(
        { width, height, left: 0, top: 0 },
        { width: paperWidth, height: paperHeight, left: (paper.left - bounds.left) * width / bounds.width, top: (paper.top - bounds.top) * height / bounds.height },
      );
      scene.style.setProperty('--cover-width', `${width}px`);
      scene.style.setProperty('--cover-height', `${height}px`);
      scene.style.setProperty('--cover-scale', String(geometry.scale));
      scene.style.setProperty('--cover-start-y', `${geometry.startY}px`);
      scene.style.setProperty('--cover-raised-y', `${geometry.raisedY}px`);
      scene.style.setProperty('--cover-start-inset', `${geometry.startInset}px`);
      scene.style.setProperty('--cover-raised-inset', `${geometry.raisedInset}px`);
      scene.style.setProperty('--cover-end-x', `${geometry.endX}px`);
      scene.style.setProperty('--cover-end-y', `${geometry.endY}px`);
      scene.dataset.coverGeometry = 'true';
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(scene);
    observer?.observe(envelope);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  const open = () => {
    if (started.current) return;
    started.current = true;
    onStart?.();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finishOpening();
      return;
    }
    setOpening(true);
  };

  const Container = preview ? 'div' : 'main';
  return <Container className={`invitation-entrance invitation-entrance-theme-${document.template_id} entrance-palette-${document.theme.palette_id} ${opening ? 'is-opening' : ''} ${preview ? 'is-preview' : ''}`}>
    <button className="invitation-envelope-button" type="button" onClick={open} aria-label="Open invitation" aria-describedby={`${headingId}${assetWarning ? ` ${warningId}` : ''}`} autoFocus={!preview}>
      <span id={headingId} className={`invitation-envelope-heading ${heading.length > 35 ? 'is-long' : heading.length > 22 ? 'is-medium' : ''}`}>
        {words.map((word, index) => <span key={index} style={{ animationDelay: `${Math.min(index, 8) * 90}ms` }}>{word}</span>)}
      </span>
      <span className="invitation-envelope-hover-area" aria-hidden="true" onPointerEnter={event => { if (event.pointerType === 'mouse') setHovering(true); }} onPointerLeave={() => setHovering(false)} />
      <span className="invitation-envelope-prompt">Tap anywhere to open</span>
      {assetWarning && <span id={warningId} className="invitation-envelope-warning">Some invitation assets could not be loaded. You can still open the invitation.</span>}
    </button>
    <div className={`invitation-envelope-scene ${hovering ? 'is-hovered' : ''}`} ref={sceneRef} aria-hidden="true" inert>
      <div className="invitation-envelope-frame" ref={envelopeRef}>
        <div className="invitation-envelope">
          <div className="invitation-envelope-open-flap" />
          <div className="invitation-envelope-back" />
          <div className="invitation-envelope-card" ref={cardRef}><InvitationCoverPreview document={document} eventName={eventName} /></div>
          <div className="invitation-envelope-pocket" />
          <div className="invitation-envelope-edge" />
          <div className="invitation-envelope-flap" />
          <div className="invitation-envelope-seal"><InvitationSeal text={text} imagePath={imagePath} font={invitationSealFont(document)} /></div>
        </div>
      </div>
    </div>
    {opening && <InvitationCelebration effect={effect} />}
  </Container>;
};
