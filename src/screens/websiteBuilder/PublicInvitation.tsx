import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Menu, X } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { getPublishedWebsite } from '../../services/websiteService';
import { getPhotoUrl } from '../../services/dataService';
import type { PublishedWebsite, WebsiteDocument } from '../../services/websiteService';
import { invitationSectionId, invitationSectionLabel, visibleInvitationSections, withLegacyInvitationSections } from '../../utils/invitationSections';
import { invitationEntranceAssetPaths, invitationEntranceFontRequests, invitationSeal } from '../../utils/invitationEntrance';
import { preloadInvitationAssets } from '../../utils/preloadInvitationAssets';
import { observeInvitationScroll } from '../../utils/invitationScrollCelebration';
import InvitationDocument from './InvitationDocument';
import { InvitationEntrance, InvitationLoading } from './InvitationEntrance';
import InvitationMusic from './InvitationMusic';
import type { InvitationMusicHandle } from './InvitationMusic';

const PublishedSectionMenu = ({ publishedDocument }: { publishedDocument: WebsiteDocument }) => {
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const sections = visibleInvitationSections(withLegacyInvitationSections(publishedDocument));

  useEffect(() => {
    const hero = document.querySelector<HTMLElement>('#published-invitation .public-invitation-hero');
    const update = () => {
      const pastHero = hero ? hero.getBoundingClientRect().bottom <= 0 : Math.max(window.scrollY, document.body.scrollTop) > 48;
      setVisible(pastHero);
      if (!pastHero) setOpen(false);
    };
    const frame = window.requestAnimationFrame(update);
    window.addEventListener('scroll', update, { passive: true });
    document.body.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
      document.body.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [publishedDocument]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLAnchorElement>('a')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const scrollBehavior = (): ScrollBehavior =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

  const goToSection = (id: string) => {
    const target = document.getElementById(id);
    if (!target) {
      console.error('Published invitation section is unavailable:', id);
      return;
    }
    setOpen(false);
    target.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    target.focus({ preventScroll: true });
  };

  const backToTop = () => {
    setOpen(false);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
    document.body.scrollTo({ top: 0, behavior: scrollBehavior() });
    document.getElementById('published-invitation')?.focus({ preventScroll: true });
  };

  if (!visible) return null;
  return <div className={`published-section-navigation invitation-ui-${publishedDocument.theme.palette_id}`} ref={menuRef}>
    <button ref={toggleRef} type="button" aria-label={open ? 'Close invitation sections' : 'Open invitation sections'} aria-expanded={open} aria-controls="published-section-links" onClick={() => setOpen(current => !current)}>
      {open ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
    </button>
    <nav id="published-section-links" aria-label="Invitation sections" hidden={!open}>
      {sections.map(section => <a key={section.id} href={`#${encodeURIComponent(invitationSectionId(section))}`} onClick={event => { event.preventDefault(); goToSection(invitationSectionId(section)); }}>{invitationSectionLabel(section)}</a>)}
      <a href="#published-invitation" onClick={event => { event.preventDefault(); backToTop(); }}>Back to top</a>
    </nav>
  </div>;
};

type CelebrationParticle = {
  id: number;
  flower: boolean;
  style: CSSProperties & {
    '--celebration-drift': string;
    '--celebration-spin': string;
    '--celebration-color': string;
  };
};

export const ScrollCelebration = ({ palette, scrollRoot }: { palette: string; scrollRoot?: HTMLElement }) => {
  const [particles, setParticles] = useState<CelebrationParticle[]>([]);

  useEffect(() => {
    let timer: number | undefined;
    let burstId = 0;
    const stopObserving = observeInvitationScroll(() => {
      burstId += 1;
      setParticles(Array.from({ length: 6 }, (_, index) => {
        const leftSide = Math.random() < 0.5;
        const style: CelebrationParticle['style'] = {
          left: `${leftSide ? 3 + Math.random() * 14 : 83 + Math.random() * 14}%`,
          top: `${10 + Math.random() * 50}%`,
          '--celebration-drift': `${(Math.random() - 0.5) * 90}px`,
          '--celebration-spin': `${Math.round((Math.random() - 0.5) * 540)}deg`,
          '--celebration-color': `var(--celebration-color-${index % 3 + 1})`,
          animationDelay: `${index * 45}ms`,
        };
        return { id: burstId * 6 + index, flower: index % 3 === 0, style };
      }));
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => setParticles([]), 1900);
    }, () => {
      if (timer !== undefined) window.clearTimeout(timer);
      setParticles([]);
    }, scrollRoot);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      stopObserving();
    };
  }, [scrollRoot]);

  return <div className={`published-scroll-celebration invitation-ui-${palette}`} aria-hidden="true">
    {particles.map(particle => <span key={particle.id} className={particle.flower ? 'celebration-flower' : 'celebration-confetti'} style={particle.style}>{particle.flower ? '✿' : ''}</span>)}
  </div>;
};

const PublishedInvitationPage = ({ slug }: { slug: string | undefined }) => {
  const [website, setWebsite] = useState<PublishedWebsite | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [assetsReady, setAssetsReady] = useState(false);
  const [assetWarning, setAssetWarning] = useState(false);
  const [opened, setOpened] = useState(false);
  const invitationRef = useRef<HTMLElement>(null);
  const musicRef = useRef<InvitationMusicHandle>(null);

  useEffect(() => {
    if (!slug) return;
    getPublishedWebsite(slug)
      .then(setWebsite)
      .catch(() => setWebsite(null))
      .finally(() => setIsLoading(false));
  }, [slug]);

  useEffect(() => {
    if (!website) return;
    const controller = new AbortController();
    const urls = invitationEntranceAssetPaths(website.published_document, website.event_name).map(getPhotoUrl);
    void preloadInvitationAssets(urls, invitationEntranceFontRequests(website.published_document), controller.signal).then(status => {
      if (status === 'cancelled') return;
      setAssetWarning(status === 'incomplete');
      setAssetsReady(true);
    });
    return () => controller.abort();
  }, [website]);

  useEffect(() => {
    if (!opened) return;
    const hash = window.location.hash;
    let target: HTMLElement | null = null;
    if (hash) {
      try {
        target = document.getElementById(decodeURIComponent(hash.slice(1)));
      } catch {
        console.warn('Invalid invitation section link:', hash);
      }
    }
    if (target) target.scrollIntoView();
    else invitationRef.current?.focus({ preventScroll: true });
  }, [opened]);

  const heroContent = website?.published_document.sections.find(section => section.type === 'hero')?.content;
  useEffect(() => {
    if (!website) return;
    const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
    const title = text(heroContent?.couple_names) || website.event_name;
    const description = text(heroContent?.message) || `Join us to celebrate ${website.event_name}.`;
    const imagePath = text(heroContent?.cover_photo_path);
    const defaultImage = import.meta.env.VITE_R2_DEFAULT_SHARE_IMAGE_URL || '/invitation-share-default.jpg';
    const image = imagePath ? new URL(getPhotoUrl(imagePath), window.location.origin).href : new URL(defaultImage, window.location.origin).href;
    const previousTitle = document.title;
    const updates: Array<[string, string, string]> = [
      ['meta[property="og:title"]', 'property', 'og:title'],
      ['meta[property="og:description"]', 'property', 'og:description'],
      ['meta[property="og:image"]', 'property', 'og:image'],
      ['meta[property="og:url"]', 'property', 'og:url'],
      ['meta[name="description"]', 'name', 'description'],
      ['meta[name="twitter:title"]', 'name', 'twitter:title'],
      ['meta[name="twitter:description"]', 'name', 'twitter:description'],
      ['meta[name="twitter:image"]', 'name', 'twitter:image'],
    ];
    const values = [title, description, image, window.location.href, description, title, description, image];
    const changed = updates.map(([selector, attribute, name], index) => {
      const existing = document.head.querySelector<HTMLMetaElement>(selector);
      const element = existing ?? document.head.appendChild(document.createElement('meta'));
      element.setAttribute(attribute, name);
      const previous = existing?.content;
      element.content = values[index];
      return () => { if (previous === undefined) element.remove(); else element.content = previous; };
    });
    const existingCanonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const canonical = existingCanonical ?? document.head.appendChild(document.createElement('link'));
    const previousCanonical = existingCanonical?.href;
    canonical.rel = 'canonical';
    canonical.href = window.location.href;
    document.title = `${title} | madeTogether`;
    return () => {
      document.title = previousTitle;
      changed.forEach(restore => restore());
      if (previousCanonical === undefined) canonical.remove(); else canonical.href = previousCanonical;
    };
  }, [website, heroContent]);

  if (isLoading) return <InvitationLoading />;
  if (!website) return <main className="public-invitation-state"><h1>Invitation not found</h1><p>This invitation is unavailable or has not been published yet.</p></main>;
  if (!assetsReady) return <InvitationLoading theme={website.published_document.template_id} />;
  const seal = invitationSeal(website.published_document, website.event_name);
  const musicPath = website.published_document.theme.music_path;
  return (
    <>
    {musicPath && <InvitationMusic ref={musicRef} src={getPhotoUrl(musicPath)} visible={opened} palette={website.published_document.theme.palette_id} />}
    {!opened ? <InvitationEntrance document={website.published_document} eventName={website.event_name} text={seal.text} imagePath={seal.imagePath} assetWarning={assetWarning} onStart={() => musicRef.current?.start()} onOpen={() => setOpened(true)} /> :
    <main ref={invitationRef} id="published-invitation" tabIndex={-1} aria-label="Published invitation">
      <InvitationDocument document={website.published_document} eventName={website.event_name} eventId={website.event_id} dietaryEnabled={website.rsvp_dietary_notes_enabled} fromEnvelope />
      <ScrollCelebration palette={website.published_document.theme.palette_id} />
      <PublishedSectionMenu publishedDocument={website.published_document} />
    </main>}
    </>
  );
};

const PublicInvitation = () => {
  const { slug } = useParams<{ slug: string }>();
  return <PublishedInvitationPage key={slug} slug={slug} />;
};

export default PublicInvitation;