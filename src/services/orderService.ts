const apiBase = import.meta.env.VITE_API_BASE_URL ?? '';
export type PackageType = 'website' | 'camera' | 'bundle';
export interface OrderItem { package_type: PackageType; guest_limit: number; photo_limit: number; }
export interface Entitlement extends OrderItem { id: string; event_id: string | null; }
export interface Entitlements { order_managed: boolean; items: Entitlement[]; }

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(body.error ?? 'Request failed');
  }
  return response.json() as Promise<T>;
}

export function submitOrder(order: { request_id: string; customer_name: string; address: string; email: string; phone: string; facebook: string; payment_method: string; items: OrderItem[] }) {
  return request<{ id: string; total_php: number }>('/api/orders', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order),
  });
}

export function getEntitlements(code: string) {
  return request<Entitlements>(`/api/hosts/${encodeURIComponent(code)}/entitlements`);
}

export function createPurchasedEvent(code: string, itemId: string, name: string, date: string) {
  return request<{ id: string; package_type: PackageType }>(`/api/hosts/${encodeURIComponent(code)}/events`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item_id: itemId, name, date }),
  });
}

export const packageLabel = (type: PackageType) => type === 'website' ? 'Digital Wedding Website' : type === 'camera' ? 'Disposable Camera Only' : 'Complete Wedding Bundle';
