import { randomInt } from 'node:crypto';
import { Router } from 'express';
import pool from '../db/index.js';
import { requireAdmin, requireCsrf } from '../middleware/adminAuth.js';
import { cameraPrice } from '../pricing.js';

export const ordersRouter = Router();
export const adminOrdersRouter = Router();
const codeCharacters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Item = { package_type: 'website' | 'camera' | 'bundle'; guest_limit: number; photo_limit: number; price_php: number };
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
const orderSortColumns = {
  date: 'orders.created_at',
  customer: 'orders.customer_name',
  total: 'orders.total_php',
  payment: 'orders.payment_status',
  status: 'orders.status',
} as const;

ordersRouter.post('/', async (req, res, next) => {
  if (process.env.VITE_DATA_PROVIDER === 'supabase') {
    return res.status(503).json({ error: 'Purchasing requires the server data provider' });
  }
  const { request_id: requestId, customer_name: name, address, email, phone, facebook, payment_method: method, items } = req.body ?? {};
  if (typeof requestId !== 'string' || !uuid.test(requestId) || !text(name, 255) || !text(address, 2000) || !text(email, 255) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !text(phone, 50) ||
      (facebook !== undefined && (typeof facebook !== 'string' || facebook.length > 2048)) ||
      !['gcash', 'maya', 'bank'].includes(method) || !Array.isArray(items) || items.length < 1 || items.length > 20) {
    return res.status(400).json({ error: 'Enter valid contact details, a payment method, and 1 to 20 packages.' });
  }
  const priced: Item[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') return res.status(400).json({ error: 'Invalid package selection' });
    if (item.package_type === 'website') priced.push({ package_type: 'website', guest_limit: 1, photo_limit: 1, price_php: 299 });
    else if (item.package_type === 'bundle') priced.push({ package_type: 'bundle', guest_limit: 30, photo_limit: 20, price_php: 499 });
    else if (item.package_type === 'camera') {
      const price = cameraPrice(item.guest_limit, item.photo_limit);
      if (price === null) return res.status(400).json({ error: 'Camera capacity must be between 1 and 2,000 photos.' });
      priced.push({ package_type: 'camera', guest_limit: item.guest_limit, photo_limit: item.photo_limit, price_php: price });
    } else return res.status(400).json({ error: 'Invalid package selection' });
  }
  const total = priced.reduce((sum, item) => sum + item.price_php, 0);
  try {
    const config = await pool.query<{ gcash: boolean; maya: boolean; bank: boolean; contact: boolean }>(
      `SELECT (gcash_details <> '' OR gcash_qr IS NOT NULL) AS gcash,
        (maya_details <> '' OR maya_qr IS NOT NULL) AS maya, bank_details <> '' AS bank,
        (proof_email <> '' OR proof_facebook <> '') AS contact FROM payment_settings WHERE id = TRUE`,
    );
    const settings = config.rows[0];
    if (!settings || !settings.contact || !settings[method as 'gcash' | 'maya' | 'bank']) {
      return res.status(409).json({ error: 'This payment method or payment contact is not configured. Please try another method or contact us.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const order = await client.query<{ id: string }>(
        `INSERT INTO orders (id, customer_name, address, email, phone, facebook, payment_method, total_php)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING RETURNING id`,
        [requestId, name.trim(), address.trim(), email.trim(), phone.trim(), (facebook ?? '').trim(), method, total],
      );
      if (!order.rows[0]) { await client.query('ROLLBACK'); return res.status(409).json({ error: `This order reference was already submitted. Contact us with reference ${requestId} before submitting again.` }); }
      for (const item of priced) {
        await client.query('INSERT INTO order_items (order_id, package_type, guest_limit, photo_limit, price_php) VALUES ($1,$2,$3,$4,$5)',
          [order.rows[0].id, item.package_type, item.guest_limit, item.photo_limit, item.price_php]);
      }
      await client.query('COMMIT');
      return res.status(201).json({ id: order.rows[0].id, total_php: total });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  } catch (error) { return next(error); }
});

adminOrdersRouter.get('/', requireAdmin, async (req, res, next) => {
  try {
    const requestedPage = Number(req.query.page ?? 1);
    if (!Number.isSafeInteger(requestedPage) || requestedPage < 1 || requestedPage > 1000000) {
      return res.status(400).json({ error: 'Invalid page' });
    }
    const sort = req.query.sort ?? 'date';
    const direction = req.query.direction ?? 'desc';
    if (typeof sort !== 'string' || !Object.prototype.hasOwnProperty.call(orderSortColumns, sort) ||
        (direction !== 'asc' && direction !== 'desc')) {
      return res.status(400).json({ error: 'Invalid order sort' });
    }
    const sortColumn = orderSortColumns[sort as keyof typeof orderSortColumns];
    const count = await pool.query<{ total: string }>('SELECT COUNT(*)::text AS total FROM orders');
    const result = await pool.query(
      `SELECT orders.*, COALESCE(json_agg(json_build_object('id', item.id, 'package_type', item.package_type,
       'guest_limit', item.guest_limit, 'photo_limit', item.photo_limit, 'price_php', item.price_php, 'event_id', item.event_id)
       ORDER BY item.id) FILTER (WHERE item.id IS NOT NULL), '[]'::json) AS items
       FROM orders LEFT JOIN order_items item ON item.order_id = orders.id
       GROUP BY orders.id ORDER BY ${sortColumn} ${direction === 'asc' ? 'ASC' : 'DESC'}, orders.id DESC LIMIT 20 OFFSET $1`,
      [(requestedPage - 1) * 20],
    );
    return res.json({ orders: result.rows, total: Number(count.rows[0].total), page: requestedPage, pageSize: 20 });
  } catch (error) { return next(error); }
});

adminOrdersRouter.patch('/:id', requireAdmin, requireCsrf, async (req, res, next) => {
  if (!uuid.test(req.params.id)) return res.status(400).json({ error: 'Invalid order ID' });
  const { payment_status: paymentStatus, approve } = req.body ?? {};
  if ((paymentStatus !== undefined && !['paid', 'unpaid'].includes(paymentStatus)) ||
      (approve !== undefined && typeof approve !== 'boolean') ||
      (paymentStatus === undefined && approve !== true)) return res.status(400).json({ error: 'Invalid order update' });
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<{ status: string; host_code: string | null }>('SELECT status, host_code FROM orders WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!result.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Order not found' }); }
      let code = result.rows[0].host_code;
      if (approve && result.rows[0].status !== 'approved') {
        for (let attempt = 0; attempt < 10 && !code; attempt++) {
          const candidate = Array.from({ length: 6 }, () => codeCharacters[randomInt(codeCharacters.length)]).join('');
          const host = await client.query<{ code: string }>('INSERT INTO hosts (code, order_managed) VALUES ($1, TRUE) ON CONFLICT (code) DO NOTHING RETURNING code', [candidate]);
          code = host.rows[0]?.code ?? null;
        }
        if (!code) throw new Error('Could not generate a host code');
      }
      await client.query(
        `UPDATE orders SET payment_status = COALESCE($2, payment_status),
         status = CASE WHEN $3 THEN 'approved' ELSE status END,
         approved_at = CASE WHEN $3 AND approved_at IS NULL THEN NOW() ELSE approved_at END,
         host_code = COALESCE($4, host_code) WHERE id = $1`,
        [req.params.id, paymentStatus ?? null, approve === true, code],
      );
      if (paymentStatus) await client.query(
        'UPDATE events SET payment_status = $2 WHERE id IN (SELECT event_id FROM order_items WHERE order_id = $1 AND event_id IS NOT NULL)',
        [req.params.id, paymentStatus],
      );
      await client.query('COMMIT');
      return res.json({ host_code: code });
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  } catch (error) { return next(error); }
});
