import { Router } from 'express';
import { pool } from '../db/index.js';

const router = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get('/:code/entitlements', async (req, res, next) => {
  try {
    const host = await pool.query<{ order_managed: boolean }>('SELECT order_managed FROM hosts WHERE code = $1 AND is_active = TRUE', [req.params.code]);
    if (!host.rows[0]) return res.status(404).json({ error: 'Host not found' });
    const items = await pool.query(
      `SELECT item.id, item.package_type, item.guest_limit, item.photo_limit, item.event_id
       FROM order_items item JOIN orders ON orders.id = item.order_id
       WHERE orders.host_code = $1 AND orders.status = 'approved' ORDER BY item.id`, [req.params.code],
    );
    return res.json({ order_managed: host.rows[0].order_managed, items: items.rows });
  } catch (error) { return next(error); }
});

router.post('/:code/events', async (req, res, next) => {
  const { item_id: itemId, name, date } = req.body ?? {};
  if (typeof itemId !== 'string' || !uuid.test(itemId) || typeof name !== 'string' ||
      !name.trim() || name.trim().length > 255 || typeof date !== 'string' || !Number.isFinite(Date.parse(date))) {
    return res.status(400).json({ error: 'Select a package and enter a valid event name and date' });
  }
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const selected = await client.query<{
        id: string; event_id: string | null; package_type: string; guest_limit: number;
        photo_limit: number; price_php: number; payment_status: string;
      }>(
        `SELECT item.*, orders.payment_status FROM order_items item
         JOIN orders ON orders.id = item.order_id JOIN hosts ON hosts.code = orders.host_code
         WHERE item.id = $1 AND orders.host_code = $2 AND orders.status = 'approved'
         AND hosts.is_active = TRUE AND hosts.order_managed = TRUE FOR UPDATE OF item`,
        [itemId, req.params.code],
      );
      const item = selected.rows[0];
      if (!item || item.event_id) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'This package is unavailable or has already been used' }); }
      const event = await client.query(
        `INSERT INTO events (name, date, guest_limit, photo_limit, host_code, package_type, enabled_filters, price_php, payment_status)
         VALUES ($1,$2,$3,$4,$5,$6,'[]'::jsonb,$7,$8) RETURNING *`,
        [name.trim(), date, item.guest_limit, item.photo_limit, req.params.code, item.package_type, item.price_php, item.payment_status],
      );
      await client.query('UPDATE order_items SET event_id = $1 WHERE id = $2', [event.rows[0].id, item.id]);
      await client.query('COMMIT');
      return res.status(201).json(event.rows[0]);
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  } catch (error) { return next(error); }
});

// Verify/login with a host code
router.post('/login', async (req, res) => {
  try {
    const { code } = req.body;

    if (!code || code.length !== 6) {
      res.status(400).json({ error: 'Host code must be exactly 6 characters' });
      return;
    }

    // Check if host code exists
    const result = await pool.query(
      'SELECT id, code, created_at FROM hosts WHERE code = $1 AND is_active = TRUE',
      [code]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Host code not found' });
      return;
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('[Hosts] Failed to login:', err);
    res.status(500).json({ error: 'Failed to verify host code' });
  }
});

// Get host info by code
router.get('/:code', async (req, res) => {
  try {
    const { code } = req.params;

    const result = await pool.query(
      'SELECT id, code, created_at FROM hosts WHERE code = $1 AND is_active = TRUE',
      [code]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Host not found' });
      return;
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('[Hosts] Failed to get host:', err);
    res.status(500).json({ error: 'Failed to get host' });
  }
});

export default router;
