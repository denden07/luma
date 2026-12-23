export type InvitationGalleryLayout = 'collage' | 'heart' | 'grid' | 'carousel' | 'strip';

export const GALLERY_PHOTO_LIMIT = 6;
export const HEART_GALLERY_POSITIONS = [
  { x: 10, y: 10, w: 23, h: 22, angle: -18 }, { x: 27, y: 3, w: 21, h: 23, angle: 13 },
  { x: 57, y: 5, w: 22, h: 22, angle: -14 }, { x: 75, y: 12, w: 21, h: 23, angle: 19 },
  { x: 3, y: 28, w: 23, h: 23, angle: 16 }, { x: 21, y: 22, w: 22, h: 24, angle: -19 },
  { x: 39, y: 27, w: 23, h: 24, angle: 11 }, { x: 58, y: 22, w: 22, h: 23, angle: -17 },
  { x: 76, y: 30, w: 21, h: 23, angle: 15 },
  { x: 9, y: 46, w: 22, h: 23, angle: -15 }, { x: 24, y: 46, w: 23, h: 24, angle: 18 },
  { x: 42, y: 42, w: 22, h: 23, angle: -11 }, { x: 60, y: 47, w: 23, h: 24, angle: 16 },
  { x: 74, y: 45, w: 21, h: 22, angle: -17 },
  { x: 22, y: 63, w: 23, h: 23, angle: -19 }, { x: 39, y: 65, w: 23, h: 23, angle: 14 },
  { x: 56, y: 62, w: 23, h: 22, angle: -16 },
  { x: 39, y: 78, w: 23, h: 20, angle: 11 },
];
export const HEART_GALLERY_PHOTO_LIMIT = HEART_GALLERY_POSITIONS.length;

export const invitationGalleryPhotoLimit = (layout: InvitationGalleryLayout): number =>
  layout === 'heart' ? HEART_GALLERY_PHOTO_LIMIT : GALLERY_PHOTO_LIMIT;

export const invitationGalleryLayout = (value: unknown): InvitationGalleryLayout =>
  value === 'collage' || value === 'heart' || value === 'carousel' || value === 'strip' ? value : 'grid';
