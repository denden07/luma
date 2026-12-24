import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, CircleAlert, MapPinned, Pause, Play, X } from 'lucide-react';
import QRCode from 'qrcode';
import { getPhotoUrl } from '../../services/dataService';
import { invitationTexture, invitationTextureStrength } from '../../services/websiteService';
import type { WebsiteDocument, WebsiteSection } from '../../services/websiteService';
import { hasInvitationAttire, invitationAttire, invitationBackgroundPath, invitationSectionId, invitationWaveDivider, withLegacyInvitationSections } from '../../utils/invitationSections';
import { invitationTimeline } from '../../utils/invitationTimeline';
import type { TimelineEntry } from '../../utils/invitationTimeline';
import { HEART_GALLERY_POSITIONS, invitationGalleryLayout, invitationGalleryPhotoLimit } from '../../utils/invitationGallery';
import type { InvitationGalleryLayout } from '../../utils/invitationGallery';
import { invitationFontSize, sectionTypography } from '../../utils/invitationTypography';
import type { InvitationColor } from '../../utils/invitationColors';
import { countdownRemaining } from '../../utils/invitationCountdown';
import { observeMediaQuery } from '../../utils/mediaQuery';
import { submitPublicGroupRsvp, submitPublicGuestRsvp, submitPublicRsvpLookup } from '../../services/rsvpService';
import type { CompanionChoice, PublicGuestMatch, ReservedSeatChoice, RsvpStatus } from '../../services/rsvpService';
import { downloadRsvpReceiptPdf, prepareRsvpReceiptPdf, rsvpAttendingGuests, rsvpNameWithSeating, rsvpStatusLabel } from '../../utils/rsvpReceiptPdf';
import type { RsvpReceipt } from '../../utils/rsvpReceiptPdf';
import CopyrightFooter from '../../components/CopyrightFooter';
import Modal from '../../components/Modal';
import './PublicInvitation.css';

type EntourageGroup = { id: string; title: string; members: string[] };

type TypographyStyle = CSSProperties & { '--invitation-heading-scale'?: number; '--invitation-detail-scale'?: number; '--invitation-texture-cover'?: string; '--invitation-texture-opacity'?: number };
type TypographyAttributes = {
  style?: TypographyStyle;
  'data-typography-custom'?: 'true';
  'data-heading-font'?: string;
  'data-detail-font'?: string;
  'data-countdown-large'?: 'true';
  'data-transparent-background'?: 'true';
  'data-texture'?: string;
};

const typographyAttributes = (section: WebsiteSection, theme: WebsiteDocument['theme']): TypographyAttributes => {
  const typography = sectionTypography(section, theme);
  const detailSize = typography.custom ? typography.detail_size : invitationFontSize(theme.detail_size);
  const countdown: TypographyAttributes = section.type === 'countdown' && detailSize >= 120 ? { 'data-countdown-large': 'true' } : {};
  const background: TypographyAttributes = theme.background_photo_path?.trim() && section.content.transparent_background === true ? { 'data-transparent-background': 'true' } : {};
  const strength = invitationTextureStrength(section.content.texture_strength);
  const texture: TypographyAttributes = {
    'data-texture': invitationTexture(section.content.texture_id),
    style: { '--invitation-texture-cover': `${100 - strength}%`, '--invitation-texture-opacity': strength / 100 },
  };
  if (!typography.custom) return { ...countdown, ...background, ...texture };
  return {
    ...countdown,
    ...background,
    ...texture,
    'data-typography-custom': 'true',
    'data-heading-font': typography.heading_font,
    'data-detail-font': typography.detail_font,
    style: { ...texture.style, '--invitation-heading-scale': typography.heading_size / 100, '--invitation-detail-scale': typography.detail_size / 100 },
  };
};

const contentText = (content: Record<string, unknown> | undefined, field: string) => typeof content?.[field] === 'string' ? content[field] as string : '';
const invitationAppearance = (document: WebsiteDocument, preview: boolean): { style: TypographyStyle; className: string } => ({
  style: {
    '--invitation-heading-scale': invitationFontSize(document.theme.heading_size) / 100,
    '--invitation-detail-scale': invitationFontSize(document.theme.detail_size) / 100,
  },
  className: `public-invitation public-invitation-${document.template_id} palette-${document.theme.palette_id} texture-${document.theme.texture_id || 'paper'} font-${document.theme.font_pair_id} section-font-${document.theme.section_font_id || 'inherit'} detail-font-${document.theme.detail_font_id || 'default'} ${invitationBackgroundPath(document) ? 'has-background-photo' : ''} ${preview ? 'invitation-document-preview' : ''}`,
});

const InvitationBackground = ({ document }: { document: WebsiteDocument }) => {
  const path = invitationBackgroundPath(document);
  return path ? <div className="public-invitation-background" aria-hidden="true"><img src={getPhotoUrl(path)} alt="" /></div> : null;
};

const InvitationCover = ({ document, eventName, decorative = false, onRsvp }: { document: WebsiteDocument; eventName: string; decorative?: boolean; onRsvp?: () => void }) => {
  const hero = document.sections.find(section => section.type === 'hero');
  if (!hero?.visible) return null;
  const hasRsvp = document.sections.some(section => section.type === 'rsvp' && section.visible);
  const coverPhotoPath = contentText(hero.content, 'cover_photo_path');
  const coverPhotoUrl = coverPhotoPath ? getPhotoUrl(coverPhotoPath) : undefined;
  const coverPosition = contentText(hero.content, 'cover_position') || 'center';
  return <section id={decorative ? undefined : invitationSectionId(hero)} tabIndex={decorative ? undefined : -1} className={`public-invitation-hero ${coverPhotoUrl ? 'has-cover' : ''}`} {...typographyAttributes(hero, { ...document.theme, background_photo_path: invitationBackgroundPath(document) })}>
    {coverPhotoUrl && <img className="public-invitation-cover-media" src={coverPhotoUrl} alt="" style={{ objectPosition: coverPosition }} />}
    <span className="public-invitation-ornament" aria-hidden="true" />
    <p className="public-invitation-date">{contentText(hero.content, 'date')}</p><h1>{contentText(hero.content, 'couple_names') || eventName}</h1><p className="public-invitation-message public-invitation-paragraph">{contentText(hero.content, 'message')}</p>
    {hasRsvp && (decorative ? <span className="public-invitation-rsvp-link" aria-hidden="true">RSVP</span> : <button type="button" className="public-invitation-rsvp-link" onClick={onRsvp}>RSVP</button>)}
  </section>;
};

export const InvitationCoverPreview = ({ document, eventName }: { document: WebsiteDocument; eventName: string }) =>
  <div {...invitationAppearance(document, true)}><InvitationBackground document={document} /><InvitationCover document={document} eventName={eventName} decorative /></div>;

const AttirePalette = ({ colors, label }: { colors: InvitationColor[]; label: string }) => colors.length > 0
  ? <div className="public-attire-palette" aria-label={label}>{colors.map((color, index) => <div key={index}><span style={{ backgroundColor: color.hex }} role="img" aria-label={color.name.trim() || `${label} color ${index + 1}`} />{color.name.trim() && <small>{color.name.trim()}</small>}</div>)}</div>
  : null;

const CameraQrCode = ({ path }: { path: string }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    void QRCode.toCanvas(canvas, new URL(path, window.location.origin).href, { width: 220, margin: 4, errorCorrectionLevel: 'H' }).catch(error => {
      if (active) {
        console.error('Could not generate camera QR code:', error);
        setFailed(true);
      }
    });
    return () => { active = false; };
  }, [path]);
  return failed
    ? <p role="status">The QR code is unavailable. Please use the camera link below.</p>
    : <canvas ref={canvasRef} className="public-camera-qr" role="img" aria-label="QR code for the event camera" />;
};

const safeDirectionsUrl = (value: string): string | null => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
};

const googleMapsEmbedUrl = (venue: string): string | null => {
  const query = venue.trim();
  if (!query) return null;
  return `https://www.google.com/maps?${new URLSearchParams({ q: query, output: 'embed' }).toString()}`;
};
const entourageGroups = (content: Record<string, unknown>): EntourageGroup[] => Array.isArray(content.groups)
  ? content.groups.filter((group): group is Record<string, unknown> => typeof group === 'object' && group !== null).map(group => ({
    id: typeof group.id === 'string' ? group.id : crypto.randomUUID(),
    title: typeof group.title === 'string' ? group.title : 'Wedding Party',
    members: Array.isArray(group.members) ? group.members.filter((member): member is string => typeof member === 'string') : [],
  }))
  : [];

interface InvitationDocumentProps {
  document: WebsiteDocument;
  eventName: string;
  eventId?: string;
  dietaryEnabled?: boolean;
  preview?: boolean;
  fromEnvelope?: boolean;
}

const InvitationCountdown = ({ targetAt, title, id, waveDivider, typography }: { targetAt: string; title: string; id: string; waveDivider: boolean; typography: TypographyAttributes }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  const remaining = countdownRemaining(targetAt, now);
  if (!remaining) return null;
  const units = [
    { label: 'Days', value: remaining.days },
    { label: 'Hours', value: remaining.hours },
    { label: 'Minutes', value: remaining.minutes },
    { label: 'Seconds', value: remaining.seconds },
  ];
  return <section className={`public-invitation-section public-invitation-countdown${waveDivider ? ' has-wave-divider' : ''}`} id={id} tabIndex={-1} {...typography}>
    <p className="public-invitation-section-kicker">{title}</p>
    <div className="public-countdown-units" role="timer" aria-label={`${remaining.days} days, ${remaining.hours} hours, ${remaining.minutes} minutes, ${remaining.seconds} seconds remaining`}>
      {units.map(unit => <div key={unit.label}><strong>{String(unit.value).padStart(2, '0')}</strong><span>{unit.label}</span></div>)}
    </div>
    <p className="public-countdown-date">{new Date(targetAt).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })}</p>
  </section>;
};

const StoryCollage = ({ photos }: { photos: string[] }) => {
  const collageRef = useRef<HTMLDivElement>(null);
  const firstPhoto = photos[0];
  const secondPhoto = photos[1];

  useEffect(() => {
    const collage = collageRef.current;
    if (!collage || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(items => {
      for (const item of items) {
        if (!item.isIntersecting) continue;
        item.target.classList.add('is-visible');
        observer.unobserve(item.target);
      }
    }, { rootMargin: '0px 0px -10% 0px' });
    collage.classList.add('story-reveal-ready');
    for (const photo of collage.children) observer.observe(photo);
    return () => {
      observer.disconnect();
      collage.classList.remove('story-reveal-ready');
    };
  }, [firstPhoto, secondPhoto]);

  return <div ref={collageRef} className={`public-story-collage ${photos.length === 1 ? 'single' : ''}`} aria-label="Our Story photos">
    {photos.map((path, index) => <div className="public-story-photo" key={`${path}-${index}`}><img src={getPhotoUrl(path)} alt={`Our Story photo ${index + 1}`} loading="lazy" decoding="async" /></div>)}
  </div>;
};

const InvitationTimeline = ({ entries, title, id, waveDivider, typography }: { entries: TimelineEntry[]; title: string; id: string; waveDivider: boolean; typography: TypographyAttributes }) => {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(items => {
      const visible = new Set(items.filter(item => item.isIntersecting).map(item => item.target));
      const children = Array.from(list.children);
      let lastVisible = -1;
      children.forEach((item, index) => { if (visible.has(item)) lastVisible = index; });
      let revealed = 0;
      for (const item of children.slice(0, lastVisible + 1)) {
        if (item.classList.contains('is-visible')) continue;
        const delay = `${Math.min(revealed++ * 120, 600)}ms`;
        if (item instanceof HTMLElement) item.style.setProperty('--timeline-reveal-delay', delay);
        const previous = item.previousElementSibling;
        if (previous instanceof HTMLElement) {
          previous.style.setProperty('--timeline-line-delay', delay);
          previous.classList.add('line-visible');
        }
        item.classList.add('is-visible');
        observer.unobserve(item);
      }
    }, { rootMargin: '0px 0px -12% 0px' });
    list.classList.add('timeline-reveal-ready');
    for (const item of list.children) {
      item.classList.toggle('line-visible', Boolean(item.nextElementSibling?.classList.contains('is-visible')));
      observer.observe(item);
    }
    return () => {
      observer.disconnect();
      list.classList.remove('timeline-reveal-ready');
    };
  }, [entries]);

  return <section className={`public-invitation-section public-invitation-timeline-section${waveDivider ? ' has-wave-divider' : ''}`} id={id} tabIndex={-1} {...typography}>
    <p className="public-invitation-section-kicker">{title}</p>
    <ol className="public-invitation-timeline" ref={listRef}>{entries.map(entry => <li key={entry.id}><div>
      {entry.time.trim() && <span className="public-timeline-time">{entry.time}</span>}
      {entry.title.trim() && <strong>{entry.title}</strong>}
      {entry.details?.trim() && <p className="public-timeline-details public-invitation-paragraph">{entry.details}</p>}
    </div></li>)}</ol>
  </section>;
};

export const RsvpBulkActions = ({ statuses, onSelect }: { statuses: RsvpStatus[]; onSelect: (status: RsvpStatus) => void }) => {
  const allAttending = statuses.length > 0 && statuses.every(status => status === 'attending');
  const allDeclined = statuses.length > 0 && statuses.every(status => status === 'declined');
  return <div className="public-rsvp-bulk" role="group" aria-label="Set attendance for everyone">
    <button type="button" aria-pressed={allAttending} onClick={() => onSelect('attending')}>{allAttending && <Check size={18} aria-hidden="true" />}Attend all</button>
    <button type="button" aria-pressed={allDeclined} onClick={() => onSelect('declined')}>{allDeclined && <Check size={18} aria-hidden="true" />}Decline all</button>
  </div>;
};

const PublicRsvpLookup = ({ eventId, eventName, buttonLabel, preview, dietaryEnabled = true }: { eventId?: string; eventName: string; buttonLabel: string; preview: boolean; dietaryEnabled?: boolean }) => {
  const [name, setName] = useState('');
  const [matches, setMatches] = useState<PublicGuestMatch[]>([]);
  const [selectedGuest, setSelectedGuest] = useState<PublicGuestMatch | null>(null);
  const [status, setStatus] = useState<RsvpStatus>('attending');
  const [needsResponse, setNeedsResponse] = useState(false);
  const [unlistedBlocked, setUnlistedBlocked] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const [isScrollable, setIsScrollable] = useState(false);
  const [page, setPage] = useState<1 | 2>(1);
  const [reservedSeats, setReservedSeats] = useState<ReservedSeatChoice[]>([]);
  const [proxy, setProxy] = useState('');
  const [declineWarningOpen, setDeclineWarningOpen] = useState(false);
  const [proxyRequired, setProxyRequired] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [receipt, setReceipt] = useState<RsvpReceipt | null>(null);
  const [pdfReady, setPdfReady] = useState(false);
  const [namedChoices, setNamedChoices] = useState<CompanionChoice[]>([]);
  const [groupChoices, setGroupChoices] = useState<CompanionChoice[]>([]);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dietaryNotes, setDietaryNotes] = useState('');
  const [message, setMessage] = useState('');
  const [errorToast, setErrorToast] = useState<{ id: number; message: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const showError = useCallback((error: unknown, fallback: string) => {
    const message = error instanceof Error && !(error instanceof TypeError) ? error.message : fallback;
    setErrorToast(current => ({ id: (current?.id ?? 0) + 1, message }));
  }, []);

  useEffect(() => {
    if (!errorToast) return;
    const timeout = window.setTimeout(() => setErrorToast(current => current?.id === errorToast.id ? null : current), 6000);
    return () => window.clearTimeout(timeout);
  }, [errorToast]);

  useEffect(() => {
    const modal = modalRef.current;
    if (!modalOpen || !modal) return;
    const update = () => {
      const hint = modal.querySelector<HTMLElement>('.public-rsvp-scroll-hint');
      const hintHeight = hint ? hint.offsetHeight + parseFloat(getComputedStyle(hint).marginBottom) : 0;
      setIsScrollable(modal.scrollHeight - hintHeight > modal.clientHeight + 1);
    };
    const observer = new ResizeObserver(update);
    for (const child of modal.children) {
      if (child instanceof HTMLElement && !child.classList.contains('public-rsvp-scroll-hint')) observer.observe(child);
    }
    window.addEventListener('resize', update);
    const frame = window.requestAnimationFrame(update);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); window.cancelAnimationFrame(frame); };
  }, [modalOpen, page, selectedGuest, reviewOpen, declineWarningOpen, receipt, unlistedBlocked, dietaryEnabled]);

  useEffect(() => {
    if (!receipt) return;
    let active = true;
    prepareRsvpReceiptPdf().then(() => { if (active) setPdfReady(true); })
      .catch(error => { if (active) showError(error, 'Could not load the PDF generator. Please try again.'); });
    return () => { active = false; };
  }, [receipt, showError]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!eventId || !name.trim()) return;
    setIsSubmitting(true);
    try { const result = await submitPublicRsvpLookup(eventId, name); setMatches(result.matches); setSelectedGuest(null); setNeedsResponse(Boolean(result.needs_response)); setUnlistedBlocked(Boolean(result.unlisted_blocked)); setModalOpen(Boolean(result.needs_response || result.unlisted_blocked)); setStatus('attending'); setPage(1); setReservedSeats([]); setProxy(''); setProxyRequired(false); setDeclineWarningOpen(false); setReviewOpen(false); setReceipt(null); setMessage(''); setErrorToast(null); }
    catch (error) { showError(error, 'Could not search invitations. Check your connection and try again.'); }
    finally { setIsSubmitting(false); }
  };

  const review = (event: React.FormEvent) => {
    event.preventDefault();
    if (!eventId || !selectedGuest) return;
    const attendingCount = namedChoices.filter(choice => choice.status === 'attending').length + reservedSeats.filter(seat => seat.status === 'attending').length;
    if (selectedGuest.group_id) { setMessage(''); setReviewOpen(true); return; }
    if (status === 'declined' && proxyRequired && attendingCount === 0) { showError(null, 'Choose an additional guest to attend as your proxy.'); return; }
    if (status === 'declined' && attendingCount > 0 && !attendingOptions.some(option => option.value === proxy)) { showError(null, 'Choose an attending additional guest as your proxy.'); return; }
    setMessage('');
    setReviewOpen(true);
  };
  const save = async () => {
    if (!eventId || !selectedGuest || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const groupStatus = groupChoices.some(choice => choice.status === 'attending') ? 'attending' : groupChoices.some(choice => choice.status === 'undecided') ? 'undecided' : 'declined';
      const saved = selectedGuest.group_id
        ? await submitPublicGroupRsvp(eventId, selectedGuest, groupChoices, dietaryEnabled ? dietaryNotes : undefined)
        : await submitPublicGuestRsvp(eventId, selectedGuest, { status, namedCompanions: namedChoices, reservedSeats, proxy: status === 'declined' && proxy ? proxy.startsWith('named:') ? { id: proxy.slice(6) } : { index: Number(proxy.slice(5)) } : null, dietaryNotes: dietaryEnabled ? dietaryNotes : undefined });
      setPdfReady(false);
      setReceipt({ kind: 'listed', guestName: selectedGuest.full_name, isGroup: Boolean(selectedGuest.group_id), status: selectedGuest.group_id ? groupStatus : status, companions: companionResponses,
        seating: seatingGuests.some(guest => guest.tableName)
          ? { invitation: selectedGuest.group_id ? undefined : seatingGuests[0], companions: selectedGuest.group_id ? seatingGuests : seatingGuests.slice(1) }
          : undefined,
        proxyName: status === 'declined' && !selectedGuest.group_id ? attendingOptions.find(option => option.value === proxy)?.label : undefined, submittedAt: saved.submitted_at, reference: saved.id });
      setReviewOpen(false); setNeedsResponse(false); setMatches([]); setMessage(''); setErrorToast(null);
    }
    catch (error) { showError(error, 'Could not save RSVP. Check your connection and try again.'); }
    finally { setIsSubmitting(false); }
  };
  const reviewUnmatchedResponse = (event: React.FormEvent) => {
    event.preventDefault();
    if (!eventId || !name.trim()) return;
    setMessage('');
    setReviewOpen(true);
  };
  const submitUnmatchedResponse = async () => {
    if (!eventId || !name.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const result = await submitPublicRsvpLookup(eventId, name, { status, partyCount: status === 'attending' ? 1 : 0, plusOneCount: 0, attendeeNames: [], contactEmail: email, contactPhone: phone, dietaryNotes: dietaryEnabled ? dietaryNotes : undefined });
      setReviewOpen(false);
      setErrorToast(null);
      if (result.matches.length) { setMatches(result.matches); setSelectedGuest(null); setNeedsResponse(false); setModalOpen(false); setMessage('We found an invitation. Please select your name below.'); }
      else { setPdfReady(false); setReceipt({ kind: 'pending', guestName: name.trim(), status, companions: [], submittedAt: new Date().toISOString() }); setNeedsResponse(false); setMessage(''); }
    }
    catch (error) { showError(error, 'Could not send RSVP. Check your connection and try again.'); }
    finally { setIsSubmitting(false); }
  };
  const openGuest = (guest: PublicGuestMatch) => {
    setSelectedGuest(guest);
    setReviewOpen(false); setReceipt(null);
    setStatus(guest.response_status ?? 'attending');
    setDeclineWarningOpen(false);
    setNamedChoices(guest.companions.map(companion => ({ id: companion.id, status: companion.status ?? 'undecided' })));
    setGroupChoices((guest.members ?? []).map(member => ({ id: member.id, status: member.status ?? 'undecided' })));
    const count = Math.max(0, guest.plus_limit - guest.companions.length);
    setReservedSeats(Array.from({ length: count }, (_, index) => guest.reserved_seats?.[index] ?? { name: '', status: 'undecided' }));
    const proxyNamed = guest.companions.find(companion => companion.is_proxy);
    const proxySeat = guest.reserved_seats?.findIndex(seat => seat.is_proxy) ?? -1;
    setProxy(proxySeat >= 0 ? `seat:${proxySeat}` : proxyNamed ? `named:${proxyNamed.id}` : '');
    setProxyRequired(guest.response_status === 'declined' && (proxySeat >= 0 || Boolean(proxyNamed)));
    setPage(1); setModalOpen(true); setMessage('');
  };
  const declineAllSeats = () => {
    setStatus('declined');
    setNamedChoices(current => current.map(choice => ({ ...choice, status: 'declined' })));
    setReservedSeats(current => current.map(seat => ({ ...seat, status: 'declined' })));
    setProxy('');
    setProxyRequired(false);
    setDeclineWarningOpen(false);
    setMessage('');
    setPage(2);
  };
  const setAllSeats = (next: RsvpStatus) => {
    setStatus(next);
    setNamedChoices(current => current.map(choice => ({ ...choice, status: next })));
    setReservedSeats(current => current.map(seat => ({ ...seat, status: next })));
    setGroupChoices(current => current.map(choice => ({ ...choice, status: next })));
    setProxy('');
    setProxyRequired(false);
    setMessage('');
  };
  const additionalCount = selectedGuest?.group_id ? (selectedGuest.members?.length ?? 0) : (selectedGuest?.plus_limit ?? 0);
  const bulkStatuses = selectedGuest?.group_id
    ? groupChoices.map(choice => choice.status)
    : [status, ...namedChoices.map(choice => choice.status), ...reservedSeats.map(seat => seat.status)];
  const attendingOptions = [
    ...(selectedGuest?.companions ?? []).filter((_, index) => namedChoices[index]?.status === 'attending').map(companion => ({ value: `named:${companion.id}`, label: companion.full_name })),
    ...reservedSeats.map((seat, index) => ({ value: `seat:${index}`, label: seat.name.trim() || `${selectedGuest?.full_name ?? name.trim()} friend #${index + 1}`, status: seat.status })).filter(seat => seat.status === 'attending'),
  ];
  const companionResponses = selectedGuest ? [
    ...(selectedGuest.group_id ? (selectedGuest.members ?? []).map((member, index) => ({ name: member.full_name, status: groupChoices[index]?.status ?? 'undecided' })) : selectedGuest.companions.map((companion, index) => ({ name: companion.full_name, status: namedChoices[index]?.status ?? 'undecided' }))),
    ...reservedSeats.map((seat, index) => ({ name: seat.name.trim() || `${selectedGuest.full_name.slice(0, 230)} friend #${index + 1}`, status: seat.status })),
  ] : [];
  const seatingGuests = selectedGuest
    ? selectedGuest.group_id
      ? (selectedGuest.members ?? []).map(member => ({ tableName: member.table_name ?? null, seatNumber: member.seat_number ?? null }))
      : [
        { tableName: selectedGuest.table_name, seatNumber: selectedGuest.seat_number },
        ...selectedGuest.companions.map(companion => ({ tableName: companion.table_name ?? null, seatNumber: companion.seat_number ?? null })),
        ...reservedSeats.map(seat => ({ tableName: seat.status === 'attending' ? seat.table_name ?? null : null, seatNumber: seat.status === 'attending' ? seat.seat_number ?? null : null })),
      ]
    : [];
  const receiptAttendees = receipt ? rsvpAttendingGuests(receipt) : [];
  return <div className="public-rsvp-lookup">
    {errorToast && createPortal(<div key={errorToast.id} className="public-rsvp-error-toast" role="alert">
      <CircleAlert size={19} aria-hidden="true" /><span>{errorToast.message}</span>
      <button type="button" aria-label="Dismiss RSVP error" onClick={() => setErrorToast(null)}><X size={17} aria-hidden="true" /></button>
    </div>, document.body)}
    <form onSubmit={preview ? event => event.preventDefault() : submit}><label>Your name or group name<input value={name} onChange={input => { setName(input.target.value); setMessage(''); setMatches([]); setModalOpen(false); setUnlistedBlocked(false); setDeclineWarningOpen(false); setReviewOpen(false); setReceipt(null); }} placeholder="Enter your name or group name" readOnly={preview} required={!preview} /></label><button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Searching...' : buttonLabel}</button></form>
    {!preview && matches.length > 0 && <div className="public-rsvp-matches" aria-label="Matching invitations"><p>Select your invitation from the list</p>{matches.map(guest => <button key={guest.id} type="button" onClick={() => openGuest(guest)}>{guest.full_name}{guest.group_id ? ' (group)' : ''}</button>)}</div>}
    {!preview && message && <p role="status">{message}</p>}
    <Modal isOpen={!preview && modalOpen} onClose={() => { if (declineWarningOpen) setDeclineWarningOpen(false); else if (reviewOpen) setReviewOpen(false); else setModalOpen(false); }} className="public-rsvp-modal" ariaLabel="RSVP response" contentRef={modalRef}>
      <button type="button" className="public-rsvp-close" onClick={() => { setDeclineWarningOpen(false); setModalOpen(false); }} aria-label="Close RSVP"><X size={20} /></button>
      {isScrollable && <p className="public-rsvp-scroll-hint">Scroll down for more ↓</p>}
      {unlistedBlocked && !selectedGuest && <div className="public-rsvp-response" role="alert"><h2>Name not on the guest list</h2><p>We couldn't find {name.trim()} on the guest list. This event does not allow RSVP requests from unlisted guests. Please contact the host if you believe this is a mistake.</p><button type="button" onClick={() => setModalOpen(false)}>Close</button></div>}
      {selectedGuest && !declineWarningOpen && !reviewOpen && !receipt && <form className="public-rsvp-response" onSubmit={review}>
        <h2>RSVP for {selectedGuest.full_name}</h2>
        <p className="public-rsvp-step">Step {page} of {additionalCount > 0 ? 2 : 1}</p>
        {page === 1 ? <>
          <div className="public-rsvp-reserved"><span>Reserved for {selectedGuest.group_id ? 'your group' : 'you'}</span><strong>{selectedGuest.group_id ? additionalCount : additionalCount + 1} {additionalCount === 0 && !selectedGuest.group_id ? 'seat' : 'seats'}</strong>{additionalCount > 0 && !selectedGuest.group_id && <p>Including {additionalCount} {additionalCount === 1 ? 'additional guest' : 'additional guests'}</p>}</div>
          {selectedGuest.group_id ? <button type="button" onClick={() => { setMessage(''); setPage(2); }}>Next: group members</button> : <>
          <label>Will you attend?<select value={status} onChange={input => { const next = input.target.value as RsvpStatus; if (next === 'declined' && additionalCount > 0 && status !== 'declined') { setDeclineWarningOpen(true); return; } setStatus(next); if (next !== 'declined') { setProxyRequired(false); setProxy(''); } }}><option value="attending">Attending</option><option value="declined">Not attending</option><option value="undecided">Still deciding</option></select></label>
          {additionalCount > 0 ? <button type="button" onClick={() => { setMessage(''); setPage(2); }}>Next: additional guests</button> : <>
            {dietaryEnabled && <label>Dietary notes<textarea value={dietaryNotes} onChange={input => setDietaryNotes(input.target.value)} rows={3} /></label>}
            <button type="submit">Review RSVP</button>
          </>}</>}
        </> : <>
          <RsvpBulkActions statuses={bulkStatuses} onSelect={setAllSeats} />
          {!selectedGuest.group_id && <p>These buttons also update your own attendance response.</p>}
          <p>Choose an attendance response for each {selectedGuest.group_id ? 'group member' : 'additional seat'}.</p>
          {selectedGuest.group_id && selectedGuest.members?.map((member, index) => <div className="public-rsvp-seat" key={member.id}>
            <strong>{member.full_name}</strong><label>Attendance<select value={groupChoices[index]?.status ?? 'undecided'} onChange={input => setGroupChoices(current => current.map((choice, position) => position === index ? { ...choice, status: input.target.value as RsvpStatus } : choice))}><option value="attending">Attending</option><option value="declined">Not attending</option><option value="undecided">Still deciding</option></select></label>
          </div>)}
          {selectedGuest.companions.map((companion, index) => <div className="public-rsvp-seat" key={companion.id}>
            <strong>{companion.full_name}</strong><label>Attendance<select value={namedChoices[index]?.status ?? 'undecided'} onChange={input => setNamedChoices(current => current.map((choice, position) => position === index ? { ...choice, status: input.target.value as RsvpStatus } : choice))}><option value="attending">Attending</option><option value="declined">Not attending</option><option value="undecided">Still deciding</option></select></label>
          </div>)}
          {reservedSeats.map((seat, index) => <div className="public-rsvp-seat" key={index}>
            <strong>Additional guest #{selectedGuest.companions.length + index + 1}</strong>
            <label>Name (optional)<input maxLength={255} value={seat.name} placeholder={`${selectedGuest.full_name.slice(0, 230)} friend #${index + 1}`} onChange={input => setReservedSeats(current => current.map((choice, position) => position === index ? { ...choice, name: input.target.value } : choice))} /></label>
            <label>Attendance<select value={seat.status} onChange={input => setReservedSeats(current => current.map((choice, position) => position === index ? { ...choice, status: input.target.value as RsvpStatus } : choice))}><option value="attending">Attending</option><option value="declined">Not attending</option><option value="undecided">Still deciding</option></select></label>
          </div>)}
          {!selectedGuest.group_id && status === 'declined' && attendingOptions.length > 0 && <label>Who will be your proxy?<select value={attendingOptions.some(option => option.value === proxy) ? proxy : ''} onChange={input => setProxy(input.target.value)} required><option value="">Choose an attending additional guest</option>{attendingOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
          {!selectedGuest.group_id && status === 'declined' && !proxyRequired && <button type="button" className="public-rsvp-decline-all" onClick={declineAllSeats}>Decline all reserved additional seats</button>}
          {dietaryEnabled && <label>Dietary notes<textarea value={dietaryNotes} onChange={input => setDietaryNotes(input.target.value)} rows={3} /></label>}
          <div className="public-rsvp-actions"><button type="button" onClick={() => { setMessage(''); setPage(1); }}>Back</button><button type="submit">Review RSVP</button></div>
        </>}
        {message && <p role="alert">{message}</p>}
      </form>}
      {needsResponse && !reviewOpen && !receipt && <form className="public-rsvp-response" onSubmit={reviewUnmatchedResponse}><h2>Name not found</h2><p>We couldn't find {name.trim()} on the guest list. You can still send an RSVP request; the host will review it before your attendance is confirmed. Additional guests are not available for unlisted names.</p><label>Your name<input value={name} onChange={input => setName(input.target.value)} required maxLength={255} /></label><label>Will you attend?<select value={status} onChange={input => setStatus(input.target.value as RsvpStatus)}><option value="attending">Attending</option><option value="declined">Not attending</option><option value="undecided">Still deciding</option></select></label><label>Email<input type="email" value={email} onChange={input => setEmail(input.target.value)} /></label><label>Contact number<input type="tel" value={phone} onChange={input => setPhone(input.target.value)} /></label>{dietaryEnabled && <label>Dietary notes<textarea value={dietaryNotes} onChange={input => setDietaryNotes(input.target.value)} rows={3} /></label>}{message && <p role="alert">{message}</p>}<button type="submit">Review request</button></form>}
      {reviewOpen && <div className="public-rsvp-review">
        <p className="public-rsvp-step">Confirm before sending</p>
        <h2>Review your {selectedGuest ? 'RSVP' : 'request'}</h2>
        {!selectedGuest && <p>Your name was not found on the guest list. The host must review this request before it can be confirmed.</p>}
        <div className="public-rsvp-review-summary">
          <p><strong>Event</strong><span>{eventName}</span></p>
          <p><strong>{selectedGuest ? 'Invitation' : 'Requested name'}</strong><span>{selectedGuest?.full_name ?? name.trim()}</span></p>
          <p><strong>{selectedGuest?.group_id ? 'Group response' : 'Your response'}</strong><span>{rsvpStatusLabel(selectedGuest?.group_id ? groupChoices.some(choice => choice.status === 'attending') ? 'attending' : groupChoices.some(choice => choice.status === 'undecided') ? 'undecided' : 'declined' : status)}</span></p>
          {companionResponses.map((companion, index) => <p key={index}><strong>{companion.name}</strong><span>{rsvpStatusLabel(companion.status)}</span></p>)}
          {selectedGuest && status === 'declined' && proxy && <p><strong>Proxy for {selectedGuest.full_name}</strong><span>{attendingOptions.find(option => option.value === proxy)?.label}</span></p>}
        </div>
        {message && <p role="alert">{message}</p>}
        <div className="public-rsvp-actions"><button type="button" autoFocus disabled={isSubmitting} onClick={() => { setReviewOpen(false); setMessage(''); }}>Edit response</button><button type="button" disabled={isSubmitting} onClick={selectedGuest ? save : submitUnmatchedResponse}>{isSubmitting ? 'Sending...' : selectedGuest ? 'Confirm and save RSVP' : 'Confirm and send to host'}</button></div>
      </div>}
      {receipt && <div className="public-rsvp-receipt" role="status" aria-label={receipt.kind === 'listed' ? 'Guest list RSVP receipt' : 'RSVP request receipt'}>
        <div className="public-rsvp-receipt-card">
          <span className="public-rsvp-receipt-kicker">madeTogether · RSVP receipt</span>
          <h2>{receipt.kind === 'listed' ? 'You are on the guest list' : 'Request sent for host review'}</h2>
          <p className="public-rsvp-receipt-event">{eventName}</p>
          <div className="public-rsvp-review-summary">
            <p><strong>{receipt.kind === 'listed' ? 'Invitation' : 'Requested name'}</strong><span>{receipt.guestName}</span></p>
            <p><strong>{receipt.kind === 'listed' ? 'Your RSVP' : 'Requested response'}</strong><span>{rsvpStatusLabel(receipt.status)}</span></p>
            {receipt.kind === 'listed' && <div className="public-rsvp-attending"><strong>Attending guests</strong>{receiptAttendees.length
              ? <ul>{receiptAttendees.map((guest, index) => <li key={index}>{rsvpNameWithSeating(guest.name, guest.seating)}</li>)}</ul>
              : <span>No guests attending</span>}</div>}
            {receipt.proxyName && <p><strong>Proxy of {receipt.guestName}</strong><span>{receipt.proxyName}</span></p>}
            <p><strong>Submitted</strong><time dateTime={receipt.submittedAt}>{new Date(receipt.submittedAt).toLocaleString()}</time></p>
          </div>
          {receipt.reference && <p className="public-rsvp-reference">Reference: {receipt.reference}</p>}
          <p className="public-rsvp-receipt-note">{receipt.kind === 'listed' ? 'Your RSVP is recorded. Download this receipt for your records.' : 'This is proof of your request, not confirmation that you are on the guest list. The host will review it.'}</p>
        </div>
        {message && <p role="alert">{message}</p>}
        <div className="public-rsvp-actions"><button type="button" autoFocus disabled={!pdfReady} onClick={() => {
          try { downloadRsvpReceiptPdf(receipt, eventName); setMessage(''); }
          catch (error) { showError(error, 'Could not download the PDF receipt. Please try again.'); }
        }}>{pdfReady ? 'Download PDF' : 'Preparing PDF...'}</button><button type="button" onClick={() => setModalOpen(false)}>Done</button></div>
      </div>}
      {selectedGuest && declineWarningOpen && <div className="public-rsvp-warning-backdrop">
        <div className="public-rsvp-warning" role="alertdialog" aria-modal="true" aria-labelledby="public-rsvp-warning-title" aria-describedby="public-rsvp-warning-description">
          <h3 id="public-rsvp-warning-title">You won't be attending?</h3>
          <p id="public-rsvp-warning-description">You have {additionalCount} reserved additional {additionalCount === 1 ? 'seat' : 'seats'}. Choose an attending additional guest as your proxy, or decline every reserved additional seat. Nothing will be saved until you submit your RSVP.</p>
          <button type="button" autoFocus onClick={() => { setStatus('declined'); setProxyRequired(true); setDeclineWarningOpen(false); setMessage(''); setPage(2); }}>Choose a proxy</button>
          <button type="button" onClick={declineAllSeats}>Decline all additional seats</button>
          <button type="button" onClick={() => setDeclineWarningOpen(false)}>Keep my response</button>
        </div>
      </div>}
    </Modal>
  </div>;
};

const InvitationGallery = ({ paths, layout }: { paths: string[]; layout: InvitationGalleryLayout }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(() => typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntil = useRef(0);
  const lastWheelAt = useRef(0);
  const galleryPaths = paths.slice(0, invitationGalleryPhotoLimit(layout));
  const count = galleryPaths.length;
  const currentIndex = count ? activeIndex % count : 0;
  const currentPreview = previewIndex !== null && count ? previewIndex % count : null;
  const movePreview = useCallback((direction: -1 | 1) => {
    if (count) setPreviewIndex(current => current === null ? null : (current + direction + count) % count);
  }, [count]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    return observeMediaQuery(preference, () => { if (preference.matches) setPlaying(false); });
  }, []);

  useEffect(() => {
    if (layout !== 'carousel' || count < 2 || !playing || hovering || focused || previewIndex !== null) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setActiveIndex(current => (current + 1) % count);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [layout, count, playing, hovering, focused, previewIndex, activeIndex]);

  useEffect(() => {
    const lightbox = lightboxRef.current;
    if (currentPreview === null || !lightbox) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        movePreview(event.key === 'ArrowLeft' ? -1 : 1);
      }
    };
    const onWheel = (event: WheelEvent) => {
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (Math.abs(delta) < 10) return;
      event.preventDefault();
      const now = Date.now();
      if (now - lastWheelAt.current < 350) return;
      lastWheelAt.current = now;
      movePreview(delta > 0 ? 1 : -1);
    };
    lightbox.addEventListener('keydown', onKeyDown);
    lightbox.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      lightbox.removeEventListener('keydown', onKeyDown);
      lightbox.removeEventListener('wheel', onWheel);
    };
  }, [currentPreview, movePreview]);

  const startTouch = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY };
  };
  const endTouch = (event: TouchEvent, target: 'preview' | 'carousel') => {
    const start = touchStart.current;
    const touch = event.changedTouches[0];
    touchStart.current = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy)) return;
    const direction = dx < 0 ? 1 : -1;
    if (target === 'preview') movePreview(direction);
    else {
      suppressClickUntil.current = Date.now() + 500;
      setActiveIndex(current => (current + direction + count) % count);
    }
  };

  if (count === 0) return <p>Photos from the celebration will appear here.</p>;
  const lightbox = <Modal isOpen={currentPreview !== null} onClose={() => setPreviewIndex(null)} className="invitation-gallery-lightbox" ariaLabel={`Gallery image ${(currentPreview ?? 0) + 1} of ${count}`} contentRef={lightboxRef}>
    {currentPreview !== null && <div className="gallery-lightbox-content" onTouchStart={startTouch} onTouchEnd={event => endTouch(event, 'preview')}>
      <button type="button" className="gallery-lightbox-close" onClick={() => setPreviewIndex(null)} aria-label="Close image preview"><X size={22} aria-hidden="true" /></button>
      {count > 1 && <button type="button" className="gallery-lightbox-previous" onClick={() => movePreview(-1)} aria-label="Previous image"><ChevronLeft size={28} aria-hidden="true" /></button>}
      <img src={getPhotoUrl(galleryPaths[currentPreview])} alt={`Celebration memory ${currentPreview + 1} of ${count}`} />
      {count > 1 && <button type="button" className="gallery-lightbox-next" onClick={() => movePreview(1)} aria-label="Next image"><ChevronRight size={28} aria-hidden="true" /></button>}
      <p aria-live="polite" aria-atomic="true">{currentPreview + 1} / {count}</p>
    </div>}
  </Modal>;

  if (layout === 'heart') {
    return <><div className="public-gallery-heart" aria-label="Heart-shaped photo collage">
      {HEART_GALLERY_POSITIONS.map(({ x, y, w, h, angle }, tileIndex) => {
        const photoIndex = tileIndex % count;
        return <button type="button" key={tileIndex} style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%`, rotate: `${angle}deg` }} onClick={() => setPreviewIndex(photoIndex)}
          aria-label={`Preview gallery image ${photoIndex + 1}${tileIndex >= count ? ' (repeated)' : ''}`} tabIndex={tileIndex >= count ? -1 : undefined}>
          <img src={getPhotoUrl(galleryPaths[photoIndex])} alt="" loading="lazy" decoding="async" />
        </button>;
      })}
    </div>{lightbox}</>;
  }

  if (layout !== 'carousel') {
    return <><div className={`public-gallery-${layout}`} data-photo-count={layout === 'collage' ? count : undefined}>{galleryPaths.map((path, index) => <button type="button" key={`${path}-${index}`} onClick={() => setPreviewIndex(index)} aria-label={`Preview gallery image ${index + 1}`}><img src={getPhotoUrl(path)} alt="" loading="lazy" decoding="async" /></button>)}</div>{lightbox}</>;
  }

  const move = (direction: -1 | 1) => setActiveIndex(current => (current + direction + count) % count);
  return (
    <div className="public-gallery-carousel" role="region" aria-label="Photo gallery" aria-roledescription="carousel"
      onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}
      onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onTouchStart={startTouch} onTouchEnd={event => endTouch(event, 'carousel')}>
      <button type="button" className="gallery-carousel-image" onClick={() => { if (Date.now() >= suppressClickUntil.current) setPreviewIndex(currentIndex); }} aria-label={`Preview gallery image ${currentIndex + 1}`}><img key={galleryPaths[currentIndex]} src={getPhotoUrl(galleryPaths[currentIndex])} alt="" loading="lazy" decoding="async" /></button>
      {count > 1 && <>
        <button type="button" className="gallery-carousel-previous" onClick={() => move(-1)} aria-label="Previous gallery photo"><ChevronLeft size={22} aria-hidden="true" /></button>
        <button type="button" className="gallery-carousel-next" onClick={() => move(1)} aria-label="Next gallery photo"><ChevronRight size={22} aria-hidden="true" /></button>
        <div className="gallery-carousel-playback"><button type="button" onClick={() => setPlaying(current => !current)} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}>{playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}{playing ? 'Pause' : 'Play'}</button></div>
        <div className="gallery-carousel-dots" aria-label={`Photo ${currentIndex + 1} of ${count}`}>{galleryPaths.map((path, index) => <button type="button" key={`${path}-${index}`} onClick={() => setActiveIndex(index)} className={index === currentIndex ? 'active' : ''} aria-label={`Show gallery photo ${index + 1}`} aria-current={index === currentIndex} />)}</div>
      </>}
      {lightbox}</div>
  );
};

const InvitationDocument = ({ document, eventName, eventId, dietaryEnabled = true, preview = false, fromEnvelope = false }: InvitationDocumentProps) => {
  const rsvpRef = useRef<HTMLElement>(null);
  const sections = withLegacyInvitationSections(document).sections;
  const hero = document.sections.find(section => section.type === 'hero');
  const heroContent = hero?.content ?? {};
  const names = contentText(heroContent, 'couple_names') || eventName;
  const appearance = invitationAppearance(document, preview);
  const sectionTheme = { ...document.theme, background_photo_path: invitationBackgroundPath(document) };
  const goToRsvp = () => {
    const target = rsvpRef.current;
    if (!target) {
      console.error('Invitation RSVP section is unavailable.');
      return;
    }
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    target.scrollIntoView({ behavior, block: 'start' });
    target.focus({ preventScroll: true });
  };

  return (
    <div key={`${document.template_id}-${document.theme.palette_id}-${document.theme.font_pair_id}`} {...appearance} className={`${appearance.className} ${fromEnvelope ? 'invitation-document-from-envelope' : ''}`}>
      <InvitationBackground document={document} />
      <InvitationCover document={document} eventName={eventName} onRsvp={goToRsvp} />
      {sections.filter(section => section.visible && section.type !== 'hero').map(section => {
        const waveClass = invitationWaveDivider(section) ? ' has-wave-divider' : '';
        const typography = typographyAttributes(section, sectionTheme);
        if (section.type === 'countdown') {
          const targetAt = contentText(section.content, 'target_at');
          return countdownRemaining(targetAt, 0) ? <InvitationCountdown key={section.id} id={invitationSectionId(section)} targetAt={targetAt} title={contentText(section.content, 'title') || 'Counting down'} waveDivider={invitationWaveDivider(section)} typography={typography} /> : null;
        }
        if (section.type === 'rsvp') return <section ref={rsvpRef} className={`public-invitation-rsvp is-visible${waveClass}`} id={invitationSectionId(section)} tabIndex={-1} key={section.id} {...typography}><div><p className="public-invitation-rsvp-kicker">Celebrate with us</p><h2>{contentText(section.content, 'title')}</h2><p>Search your name to find your invitation and respond.</p><PublicRsvpLookup eventId={eventId} eventName={names} dietaryEnabled={dietaryEnabled} buttonLabel={contentText(section.content, 'button_label') || 'Respond'} preview={preview} /></div></section>;
        if (section.type === 'camera') {
          const path = eventId ? `/e/${encodeURIComponent(eventId)}` : '';
          return <section className={`public-invitation-section public-invitation-camera${waveClass}`} id={invitationSectionId(section)} tabIndex={-1} key={section.id} {...typography}>
            <p className="public-invitation-section-kicker">{contentText(section.content, 'title')}</p>
            <p className="public-invitation-paragraph">{contentText(section.content, 'message')}</p>
            {path ? <>
              <CameraQrCode key={path} path={path} />
              <p>Scan the QR code or use the link below.</p>
              <a className="public-camera-link" href={path} onClick={preview ? event => event.preventDefault() : undefined} aria-disabled={preview || undefined}>Open the camera</a>
            </> : <p role="alert">The camera link is unavailable for this invitation.</p>}
          </section>;
        }
        if (section.type === 'story') {
          const photos = Array.isArray(section.content.photo_paths) ? section.content.photo_paths.filter((path): path is string => typeof path === 'string' && Boolean(path.trim())).slice(0, 2) : [];
          return <section className={`public-invitation-section public-invitation-story${waveClass}`} id={invitationSectionId(section)} tabIndex={-1} key={section.id} {...typography}>
            <p className="public-invitation-section-kicker">{contentText(section.content, 'title')}</p>
            <p className="public-invitation-paragraph">{contentText(section.content, 'body')}</p>
            {photos.length > 0 && <StoryCollage photos={photos} />}
          </section>;
        }
        if (section.type === 'details') {
          const venue = contentText(section.content, 'venue');
          const ceremonyPlace = contentText(section.content, 'ceremony_place');
          const venueDirections = safeDirectionsUrl(contentText(section.content, 'venue_directions_url') || contentText(section.content, 'directions_url'));
          const ceremonyDirections = safeDirectionsUrl(contentText(section.content, 'ceremony_directions_url'));
          const locations = [
            { label: 'Ceremony', place: ceremonyPlace, time: contentText(section.content, 'ceremony_time'), directions: ceremonyDirections },
            { label: 'Reception', place: venue, time: contentText(section.content, 'venue_time'), directions: venueDirections },
          ].filter(location => location.place || location.time);
          return <section className={`public-invitation-section public-invitation-details${waveClass}`} id={invitationSectionId(section)} tabIndex={-1} key={section.id} {...typography}>
            <p className="public-invitation-section-kicker">{contentText(section.content, 'title')}</p>
            {locations.length > 0 && <div className="public-invitation-locations">{locations.map(location => {
              const mapEmbedUrl = googleMapsEmbedUrl(location.place);
              return <article key={location.label}>
                <p className="public-location-label">{location.label}</p>
                {location.place && <p className="public-location-place">{location.place}</p>}
                {location.time && <p>{location.time}</p>}
                {mapEmbedUrl && <iframe className="public-invitation-map" title={`Map for ${location.place}`} src={mapEmbedUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
                {location.directions && <a className="public-invitation-directions" href={location.directions} target="_blank" rel="noreferrer"><MapPinned size={18} aria-hidden="true" /> Get directions</a>}
              </article>;
            })}</div>}
          </section>;
        }
        if (section.type === 'timeline') {
          const entries = invitationTimeline(section.content).filter(entry => entry.time.trim() || entry.title.trim() || entry.details?.trim());
          if (entries.length === 0) return null;
          return <InvitationTimeline key={section.id} id={invitationSectionId(section)} title={contentText(section.content, 'title')} entries={entries} waveDivider={invitationWaveDivider(section)} typography={typography} />;
        }
        if (section.type === 'attire') {
          const { motif, male, female, note, colors, maleColors, femaleColors } = invitationAttire(section.content);
          if (!hasInvitationAttire(section.content)) return null;
          return <section className={`public-invitation-section public-invitation-attire${waveClass}`} id={invitationSectionId(section)} tabIndex={-1} key={section.id} {...typography}>
            <p className="public-invitation-section-kicker">{contentText(section.content, 'title')}</p>
            {motif && <p className="public-attire-motif">{motif}</p>}
            {(male || female || maleColors.length > 0 || femaleColors.length > 0) && <div className="public-attire-types">
              {(male || maleColors.length > 0) && <div><h3>Male attire</h3>{male && <p>{male}</p>}<AttirePalette colors={maleColors} label="Male attire palette" /></div>}
              {(female || femaleColors.length > 0) && <div><h3>Female attire</h3>{female && <p>{female}</p>}<AttirePalette colors={femaleColors} label="Female attire palette" /></div>}
            </div>}
            {note && <p>{note}</p>}
            <AttirePalette colors={colors} label="Clothing color palette" />
          </section>;
        }
        if (section.type === 'gifts') {
          const instructions = contentText(section.content, 'instructions');
          if (!instructions.trim()) return null;
          return <section className={`public-invitation-section public-invitation-gifts${waveClass}`} id={invitationSectionId(section)} tabIndex={-1} key={section.id} {...typography}>
            <p className="public-invitation-section-kicker">{contentText(section.content, 'title')}</p>
            <p className="public-invitation-paragraph">{instructions}</p>
          </section>;
        }
        if (section.type === 'gallery') {
          const paths = Array.isArray(section.content.photo_paths) ? section.content.photo_paths.filter((path): path is string => typeof path === 'string') : [];
          const layout = invitationGalleryLayout(section.content.layout);
          return <section className={`public-invitation-section public-invitation-gallery${waveClass}`} id={invitationSectionId(section)} tabIndex={-1} key={section.id} {...typography}><p className="public-invitation-section-kicker">{contentText(section.content, 'title')}</p><InvitationGallery paths={paths} layout={layout} /></section>;
        }
        if (section.type === 'entourage') {
          const groups = entourageGroups(section.content).map(group => ({ ...group, members: group.members.map(member => member.trim()).filter(Boolean) }));
          const sponsors = groups.find(group => group.id === 'sponsors');
          const party = groups.filter(group => group.id !== 'sponsors' && group.members.length > 0);
          return <section className={`public-invitation-section public-invitation-entourage${waveClass}`} id={invitationSectionId(section)} tabIndex={-1} key={section.id} {...typography}>
            {(party.length > 0 || !sponsors?.members.length) && <p className="public-invitation-section-kicker">{contentText(section.content, 'title')}</p>}
            {party.length > 0 && <div className="public-entourage-party">{party.map(group => <article key={group.id}>
              <h2>{group.title}</h2>
              <ul>{group.members.map((member, index) => <li key={`${index}-${member}`}>{member}</li>)}</ul>
            </article>)}</div>}
            {sponsors && sponsors.members.length > 0 && <div className={`public-entourage-sponsors ${party.length > 0 ? 'has-party' : ''}`}>
              <h2 className="public-invitation-section-kicker">{sponsors.title}</h2>
              <ul>{sponsors.members.map((member, index) => <li key={`${index}-${member}`}>{member}</li>)}</ul>
            </div>}
          </section>;
        }
        if (section.type === 'closing') return <section className={`public-invitation-section public-invitation-closing${waveClass}`} id={invitationSectionId(section)} tabIndex={-1} key={section.id} {...typography}><p className="public-invitation-paragraph">{contentText(section.content, 'message')}</p></section>;
        return null;
      })}
      <CopyrightFooter className="public-invitation-footer" />
    </div>
  );
};

export default InvitationDocument;