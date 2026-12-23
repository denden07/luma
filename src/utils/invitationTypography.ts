import type { WebsiteDocument, WebsiteSection } from '../services/websiteService';

export const INVITATION_FONT_OPTIONS = [
  { id: 'modern', name: 'Clean' },
  { id: 'editorial', name: 'Editorial' },
  { id: 'classic', name: 'Classic' },
  { id: 'cursive', name: 'Cursive' },
  { id: 'elegant-script', name: 'Elegant script' },
] as const;

export type InvitationFont = typeof INVITATION_FONT_OPTIONS[number]['id'];
export type InvitationDetailFont = InvitationFont | 'default';
export type SectionTypography = {
  custom: boolean;
  heading_font: InvitationFont;
  detail_font: InvitationDetailFont;
  heading_size: number;
  detail_size: number;
};

export const MIN_FONT_SIZE = 70;
export const MAX_FONT_SIZE = 160;
export const invitationFontSize = (value: unknown): number =>
  typeof value === 'number' && Number.isInteger(value) && value >= MIN_FONT_SIZE && value <= MAX_FONT_SIZE ? value : 100;

const isFont = (value: unknown): value is InvitationFont =>
  INVITATION_FONT_OPTIONS.some(option => option.id === value);

export const sectionTypography = (section: WebsiteSection, theme: WebsiteDocument['theme']): SectionTypography => {
  const saved = section.content.typography;
  const value = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as Record<string, unknown> : {};
  const globalHeading = section.type === 'hero' ? theme.font_pair_id : theme.section_font_id;
  const heading = isFont(globalHeading) ? globalHeading : isFont(theme.font_pair_id) ? theme.font_pair_id : 'editorial';
  const detail = isFont(theme.detail_font_id) ? theme.detail_font_id : 'default';
  return {
    custom: value.custom === true,
    heading_font: isFont(value.heading_font) ? value.heading_font : heading,
    detail_font: value.detail_font === 'default' || isFont(value.detail_font) ? value.detail_font : detail,
    heading_size: value.heading_size === undefined ? invitationFontSize(theme.heading_size) : invitationFontSize(value.heading_size),
    detail_size: value.detail_size === undefined ? invitationFontSize(theme.detail_size) : invitationFontSize(value.detail_size),
  };
};
