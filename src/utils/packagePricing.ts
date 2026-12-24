export function cameraPrice(guests: number, photosPerGuest: number): number | null {
  if (!Number.isSafeInteger(guests) || !Number.isSafeInteger(photosPerGuest) ||
      guests < 1 || photosPerGuest < 1 || guests > 2000 || photosPerGuest > 2000) return null;
  const capacity = guests * photosPerGuest;
  if (capacity <= 150) return 199;
  if (capacity <= 250) return 249;
  if (capacity <= 500) return 399;
  if (capacity <= 1000) return 599;
  if (capacity <= 1500) return 799;
  if (capacity <= 2000) return 999;
  return null;
}
