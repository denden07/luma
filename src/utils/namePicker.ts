import type { InvitationGuest } from '../services/guestService';

export function parseNames(input: string): string[] {
  return input.split(/\r?\n/).map(name => name.trim()).filter(Boolean);
}

export function confirmedGuestNames(guests: Pick<InvitationGuest, 'full_name' | 'rsvp_status'>[]): string[] {
  return guests.filter(guest => guest.rsvp_status === 'attending').map(guest => guest.full_name);
}

export function removeNameAt(names: string[], index: number): string[] {
  return names.filter((_, nameIndex) => nameIndex !== index);
}

export function wheelRotation(currentRotation: number, index: number, count: number): number {
  const target = 360 - (index + 0.5) * 360 / count;
  const current = ((currentRotation % 360) + 360) % 360;
  return currentRotation + 5 * 360 + (target - current + 360) % 360;
}
