export function photoUrl(storagePath: string, apiBaseUrl: string, publicBaseUrl?: string): string {
  if (publicBaseUrl) return `${publicBaseUrl.replace(/\/+$/, '')}${storagePath}`;
  return `${apiBaseUrl}/uploads${storagePath}`;
}
