import type { Event } from './apiService';
import type { PackageType } from './orderService';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

export interface AdminEvent extends Event {
  host_code: string;
  participant_count: number;
  photo_count: number;
}

export interface AdminHost {
  id: string;
  code: string;
  is_active: boolean;
  created_at: string;
  event_count: number;
}

export interface PaymentSettings {
  proof_email: string;
  proof_facebook: string;
  gcash_details: string;
  maya_details: string;
  bank_details: string;
  has_gcash_qr: boolean;
  has_maya_qr: boolean;
  updated_at: string;
}
export interface AdminOrder {
  id: string;
  customer_name: string;
  address: string;
  email: string;
  phone: string;
  facebook: string;
  payment_method: 'gcash' | 'maya' | 'bank';
  payment_status: 'unpaid' | 'paid';
  status: 'pending' | 'approved';
  total_php: number;
  host_code: string | null;
  created_at: string;
  items: Array<{ id: string; package_type: PackageType; guest_limit: number; photo_limit: number; price_php: number; event_id: string | null }>;
}

function getCsrfToken() {
  return document.cookie
    .split('; ')
    .find(cookie => cookie.startsWith('luma_admin_csrf_v2='))
    ?.split('=')[1];
}

async function adminFetch(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  const csrfToken = getCsrfToken();
  if (csrfToken && !['GET', 'HEAD'].includes(options.method ?? 'GET')) headers.set('X-CSRF-Token', csrfToken);
  const response = await fetch(`${API_BASE_URL}/api/admin${path}`, { ...options, headers, credentials: 'same-origin' });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(body.error ?? 'Request failed');
  }
  return response;
}

export async function loginAdmin(email: string, password: string) {
  await adminFetch('/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
}

export async function getAdminSession() {
  const response = await adminFetch('/session');
  return response.json() as Promise<{ authenticated: true; adminId: string }>;
}

export async function logoutAdmin() {
  await adminFetch('/logout', { method: 'POST' });
}

export async function getAdminEventsForMonth(year: number, month: number) {
  const response = await adminFetch(`/events/month?year=${year}&month=${month}`);
  return response.json() as Promise<AdminEvent[]>;
}

export async function generateAdminHostCode() {
  const response = await adminFetch('/host-codes', { method: 'POST' });
  return response.json() as Promise<{ id: string; code: string; created_at: string }>;
}

export async function updateAdminEvent(eventId: string, changes: Partial<Pick<Event, 'is_active' | 'price_php' | 'payment_status'>>) {
  const response = await adminFetch(`/events/${eventId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  });
  return response.json() as Promise<Event>;
}

export interface AdminHostsPage {
  hosts: AdminHost[];
  page: number;
  pageSize: number;
  total: number;
}

export async function getAdminHostsPage(params: { page: number; pageSize: number; search?: string; startDate?: string; endDate?: string }) {
  const search = new URLSearchParams({ page: String(params.page), page_size: String(params.pageSize) });
  if (params.search) search.set('search', params.search);
  if (params.startDate) search.set('start_date', params.startDate);
  if (params.endDate) search.set('end_date', params.endDate);
  const response = await adminFetch(`/hosts/page?${search.toString()}`);
  return response.json() as Promise<AdminHostsPage>;
}

export interface AdminEventsPage {
  events: AdminEvent[];
  page: number;
  pageSize: number;
  total: number;
}

export async function getAdminEventsPage(params: { page: number; pageSize: number; hostCode?: string; status?: string; payment?: string; startDate?: string; endDate?: string; sort?: string }) {
  const search = new URLSearchParams({ page: String(params.page), page_size: String(params.pageSize), sort: params.sort ?? 'date' });
  if (params.hostCode) search.set('host_code', params.hostCode);
  if (params.status && params.status !== 'all') search.set('status', params.status);
  if (params.payment && params.payment !== 'all') search.set('payment', params.payment);
  if (params.startDate) search.set('start_date', params.startDate);
  if (params.endDate) search.set('end_date', params.endDate);
  const response = await adminFetch(`/events/page?${search.toString()}`);
  return response.json() as Promise<AdminEventsPage>;
}

export async function updateAdminHost(hostId: string, isActive: boolean) {
  const response = await adminFetch(`/hosts/${hostId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_active: isActive }),
  });
  return response.json() as Promise<AdminHost>;
}

export async function getPaymentSettings() {
  const response = await adminFetch('/payment-settings');
  return response.json() as Promise<PaymentSettings>;
}

export async function savePaymentSettings(settings: Pick<PaymentSettings, 'proof_email' | 'proof_facebook' | 'gcash_details' | 'maya_details' | 'bank_details'>) {
  const response = await adminFetch('/payment-settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  return response.json() as Promise<PaymentSettings>;
}

export async function changePaymentQr(type: 'gcash' | 'maya', file?: File) {
  const body = file ? new FormData() : undefined;
  if (file) body?.append('qr', file);
  const response = await adminFetch(`/payment-settings/qr/${type}`, {
    method: file ? 'POST' : 'DELETE',
    body,
  });
  return response.json() as Promise<PaymentSettings>;
}

export type OrderSort = 'date' | 'customer' | 'total' | 'payment' | 'status';
export type SortDirection = 'asc' | 'desc';

export async function getAdminOrders(page: number, sort: OrderSort, direction: SortDirection) {
  const search = new URLSearchParams({ page: String(page), sort, direction });
  const response = await adminFetch(`/orders?${search}`);
  return response.json() as Promise<{ orders: AdminOrder[]; total: number; page: number; pageSize: number }>;
}

export async function updateAdminOrder(id: string, changes: { payment_status?: 'unpaid' | 'paid'; approve?: true }) {
  const response = await adminFetch(`/orders/${encodeURIComponent(id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes),
  });
  return response.json() as Promise<{ host_code: string | null }>;
}