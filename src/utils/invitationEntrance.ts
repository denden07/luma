import type { WebsiteDocument } from '../services/websiteService';
import { invitationGalleryLayout, invitationGalleryPhotoLimit } from './invitationGallery';
import { invitationBackgroundPath } from './invitationSections';
import { INVITATION_FONT_OPTIONS } from './invitationTypography';
import type { InvitationFont } from './invitationTypography';

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';

export const DEFAULT_ENTRANCE_HEADING = 'You are invited';
export const invitationEntranceHeading = (document: WebsiteDocument) =>
  text(document.sections.find(section => section.type === 'hero')?.content.entrance_heading) || DEFAULT_ENTRANCE_HEADING;

export type InvitationEntranceEffect = 'confetti' | 'flowers' | 'both' | 'none';
export const invitationEntranceEffect = (document: WebsiteDocument): InvitationEntranceEffect => {
  const effect = document.sections.find(section => section.type === 'hero')?.content.entrance_effect;
  return effect === 'flowers' || effect === 'both' || effect === 'none' ? effect : 'confetti';
};

export const lockInvitationScroll = (): (() => void) => {
  const styles = [document.documentElement.style, document.body.style].flatMap(style =>
    ['overflow-x', 'overflow-y'].map(property => ({
      style, property, value: style.getPropertyValue(property), priority: style.getPropertyPriority(property),
    })),
  );
  styles.forEach(({ style, property }) => style.setProperty(property, 'hidden'));
  const onTouchMove = (event: TouchEvent) => {
    if (event.touches.length === 1 && event.cancelable) event.preventDefault();
  };
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  return () => {
    document.removeEventListener('touchmove', onTouchMove);
    styles.forEach(({ style, property, value, priority }) => {
      if (value) style.setProperty(property, value, priority);
      else style.removeProperty(property);
    });
  };
};

export const observeInvitationReveal = (card: EventTarget, onFinish: () => void): (() => void) => {
  let finished = false;
  const finish = () => {
    if (finished) return;
    cleanup();
    onFinish();
  };
  const onAnimationEnd = (event: Event) => {
    if (event.target === card && 'animationName' in event && event.animationName === 'invitation-card-reveal') finish();
  };
  const timeout = window.setTimeout(() => {
    console.warn('Invitation opening animation did not finish; opening the invitation.');
    finish();
  }, 10000);
  const cleanup = () => {
    finished = true;
    window.clearTimeout(timeout);
    card.removeEventListener('animationend', onAnimationEnd);
  };
  card.addEventListener('animationend', onAnimationEnd);
  return cleanup;
};

export const invitationSealFont = (document: WebsiteDocument): InvitationFont => {
  const font = document.sections.find(section => section.type === 'hero')?.content.seal_font;
  return INVITATION_FONT_OPTIONS.find(option => option.id === font)?.id ?? 'editorial';
};

export const invitationCoverGeometry = (
  bounds: Pick<DOMRectReadOnly, 'width' | 'height' | 'left' | 'top'>,
  paper: Pick<DOMRectReadOnly, 'width' | 'height' | 'left' | 'top'>,
) => {
  const scale = paper.width / bounds.width;
  const startY = paper.height * .06;
  const raisedY = -paper.height * .49;
  // Keep the cover inside the pocket to avoid a subpixel seam at its lower edge.
  const bottomInset = (y: number) => Math.max(0, bounds.height - (paper.height - y - 2) / scale);
  return {
    scale,
    startY,
    raisedY,
    startInset: bottomInset(startY),
    raisedInset: bottomInset(raisedY),
    endX: bounds.left - paper.left,
    endY: bounds.top - paper.top,
  };
};

export const invitationSeal = (document: WebsiteDocument, eventName: string) => {
  const hero = document.sections.find(section => section.type === 'hero');
  const content = hero?.content;
  const names = text(content?.couple_names) || eventName.trim();
  const parts = names.split(/\s*(?:&|\+|\band\b)\s*/i).filter(Boolean);
  const words = names.split(/\s+/).filter(Boolean);
  const initials = (parts.length > 1 ? parts : words.length > 1 ? [words[0], words[words.length - 1]] : words)
    .map(part => Array.from(part.trim())[0] || '').join(' & ').toLocaleUpperCase();
  return {
    text: text(content?.seal_text) || initials || '♥',
    imagePath: content?.seal_mode === 'image' ? text(content.seal_image_path) : '',
  };
};

export const invitationEntranceAssetPaths = (document: WebsiteDocument, eventName: string): string[] => {
  const paths = [invitationSeal(document, eventName).imagePath];
  if (document.sections.some(section => section.visible && section.content.transparent_background === true)) {
    paths.push(invitationBackgroundPath(document));
  }
  for (const section of document.sections) {
    if (!section.visible) continue;
    if (section.type === 'hero') paths.push(text(section.content.cover_photo_path));
    if (section.type === 'story' || section.type === 'gallery') {
      const selected = Array.isArray(section.content.photo_paths)
        ? section.content.photo_paths.filter((path): path is string => typeof path === 'string')
        : [];
      const photos = section.type === 'story' ? selected.filter(path => Boolean(path.trim())) : selected;
      const limit = section.type === 'story' ? 2 : invitationGalleryPhotoLimit(invitationGalleryLayout(section.content.layout));
      paths.push(...photos.slice(0, limit));
    }
  }
  return [...new Set(paths.filter(path => Boolean(path.trim())))];
};

export const invitationEntranceFontRequests = (document: WebsiteDocument): string[] => {
  const selected: unknown[] = [document.theme.font_pair_id, document.theme.section_font_id, document.theme.detail_font_id, invitationSealFont(document)];
  for (const section of document.sections) {
    const typography = section.content.typography;
    if (!section.visible || !typography || typeof typography !== 'object' || Array.isArray(typography)) continue;
    const values = typography as Record<string, unknown>;
    if (values.custom === true) selected.push(values.heading_font, values.detail_font);
  }
  const fonts = ['400 16px "DM Sans"', '700 16px "DM Sans"', '400 24px "Cormorant Garamond"', 'italic 500 24px "Cormorant Garamond"'];
  if (selected.includes('cursive')) fonts.push('400 24px "Caveat"');
  if (selected.includes('elegant-script')) fonts.push('400 24px "Great Vibes"');
  return fonts;
};
