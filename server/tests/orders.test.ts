import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import pg from 'pg';

test('orders issue one code and enforce purchased packages and capacity', { timeout: 30000 }, async context => {
  const schema = `order_test_${randomUUID().replace(/-/g, '')}`;
  const setup = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000 });
  let created = false;
  try {
    try { await setup.query(`CREATE SCHEMA "${schema}"`); created = true; }
    catch { context.skip('Could not create isolated Postgres test schema'); return; }
    const client = await setup.connect();
    try {
      await client.query(`SET search_path TO "${schema}"`);
      await client.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
      await client.query(await readFile(new URL('../db/migration-add-host-code.sql', import.meta.url), 'utf8'));
    } finally { client.release(); }
    process.env.PGOPTIONS = `-c search_path=${schema}`;
    const { default: pool } = await import('../db/index.js');
    const { default: app } = await import('../app.js');
    const { createAdminSession } = await import('../middleware/adminAuth.js');
    await pool.query("UPDATE payment_settings SET gcash_details = 'Account', proof_email = 'proof@example.test'");
    const account = await pool.query<{ id: string }>("INSERT INTO admin_accounts (email, password_hash) VALUES ('admin@example.test', 'test') RETURNING id");
    const session = await createAdminSession(account.rows[0].id);
    const adminHeaders = { cookie: `luma_admin_session=${session.token}`, 'x-csrf-token': session.csrfToken, 'content-type': 'application/json' };
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
    });
    const patch = (path: string, body: unknown) => fetch(`${base}${path}`, { method: 'PATCH', headers: adminHeaders, body: JSON.stringify(body) });
    try {
      const request = {
        request_id: randomUUID(), customer_name: 'Test customer', address: 'Test address', email: 'customer@example.test',
        phone: '09123456789', facebook: '', payment_method: 'gcash',
        items: [{ package_type: 'website', price_php: 1 }, { package_type: 'website', price_php: 1 }, { package_type: 'camera', guest_limit: 2, photo_limit: 1, price_php: 1 }, { package_type: 'bundle', price_php: 1 }],
      };
      assert.equal((await post('/orders', { ...request, request_id: randomUUID(), items: [{ package_type: 'camera', guest_limit: 2001, photo_limit: 1 }] })).status, 400);
      assert.equal((await post('/orders', { ...request, request_id: randomUUID(), payment_method: 'maya' })).status, 409);
      const submitted = await post('/orders', request);
      assert.equal(submitted.status, 201);
      const order = await submitted.json();
      assert.equal(order.total_php, 1296);
      assert.equal((await post('/orders', request)).status, 409);
      assert.equal((await fetch(`${base}/admin/orders`)).status, 401);
      const approvals = await Promise.all([patch(`/admin/orders/${order.id}`, { approve: true }), patch(`/admin/orders/${order.id}`, { approve: true })]);
      assert.deepEqual(approvals.map(response => response.status), [200, 200]);
      const codes = await Promise.all(approvals.map(response => response.json()));
      assert.equal(codes[0].host_code, codes[1].host_code);
      const code = codes[0].host_code as string;
      const listing = await (await fetch(`${base}/hosts/${code}/entitlements`)).json();
      assert.equal(listing.items.length, 4);
      const websites = listing.items.filter((item: { package_type: string }) => item.package_type === 'website');
      assert.equal(websites.length, 2);
      const camera = listing.items.find((item: { package_type: string }) => item.package_type === 'camera');
      const bundle = listing.items.find((item: { package_type: string }) => item.package_type === 'bundle');
      const date = new Date(Date.now() + 86400000).toISOString();
      const websiteEventResponse = await post(`/hosts/${code}/events`, { item_id: websites[0].id, name: 'Website event', date });
      assert.equal(websiteEventResponse.status, 201);
      const websiteEvent = await websiteEventResponse.json();
      const secondWebsite = await post(`/hosts/${code}/events`, { item_id: websites[1].id, name: 'Second website', date });
      assert.equal(secondWebsite.status, 201);
      const secondWebsiteEvent = await secondWebsite.json();
      assert.equal((await post(`/hosts/${code}/events`, { item_id: websites[1].id, name: 'Reused website', date })).status, 409);
      const bundleResponse = await post(`/hosts/${code}/events`, { item_id: bundle.id, name: 'Bundle event', date });
      assert.equal(bundleResponse.status, 201);
      const bundleEvent = await bundleResponse.json();
      assert.equal(bundleEvent.package_type, 'bundle');
      assert.equal((await fetch(`${base}/events/${secondWebsiteEvent.id}/photos`)).status, 403);
      assert.equal((await fetch(`${base}/events/${bundleEvent.id}/photos`)).status, 200);
      const creates = await Promise.all([post(`/hosts/${code}/events`, { item_id: camera.id, name: 'Camera event', date }), post(`/hosts/${code}/events`, { item_id: camera.id, name: 'Duplicate event', date })]);
      assert.deepEqual(creates.map(response => response.status).sort(), [201, 409]);
      const cameraEvent = await creates.find(response => response.status === 201)!.json();
      assert.equal((await post('/events', { host_code: code, name: 'Bypass', date, enabled_filters: ['original'] })).status, 403);
      assert.equal((await fetch(`${base}/events/${cameraEvent.id}/website?host_code=${code}`)).status, 403);
      assert.equal((await fetch(`${base}/events/${websiteEvent.id}/photos`)).status, 403);
      assert.equal((await post('/rsvp/lookup', { event_id: cameraEvent.id, name: 'Test guest' })).status, 404);
      assert.equal((await post(`/events/${websiteEvent.id}/cover`, { host_code: code })).status, 400);
      const doc = { schema_version: 1, template_id: 'garden', theme: { palette_id: 'garden', font_pair_id: 'modern' }, sections: [{ id: 'camera', type: 'camera', visible: true, content: {} }] };
      const saveWebsite = (eventId: string, document: unknown) => fetch(`${base}/events/${eventId}/website`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ host_code: code, document }) });
      assert.equal((await saveWebsite(websiteEvent.id, doc)).status, 403);
      assert.equal((await saveWebsite(bundleEvent.id, doc)).status, 200);
      doc.sections[0].visible = false;
      assert.equal((await saveWebsite(websiteEvent.id, doc)).status, 200);
      assert.equal((await post(`/events/${websiteEvent.id}/website/publish`, { host_code: code, slug: `${websiteEvent.id}-test` })).status, 200);
      assert.equal((await (await fetch(`${base}/events/${cameraEvent.id}`)).json()).host_code, undefined);
      assert.equal((await (await fetch(`${base}/events`)).json()).some((event: { host_code?: string }) => event.host_code !== undefined), false);
      assert.equal((await post(`/events/${cameraEvent.id}/participants`, { name: 'Early guest' })).status, 409);
      const opening = new Date(Date.now() + 3600000).toISOString();
      const closing = new Date(Date.now() + 7200000).toISOString();
      const configured = await fetch(`${base}/events/${cameraEvent.id}/camera-settings`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ host_code: code, start_time: opening, end_time: closing, enabled_filters: ['original'] }) });
      assert.equal(configured.status, 200);
      await pool.query("UPDATE events SET start_time = NOW() - INTERVAL '1 minute' WHERE id = $1", [cameraEvent.id]);
      const guests = await Promise.all(Array.from({ length: 3 }, (_, i) => post(`/events/${cameraEvent.id}/participants`, { id: randomUUID(), name: `Guest ${i}` })));
      assert.equal(guests.filter(response => response.status === 201).length, 2);
      const guest = await guests.find(response => response.status === 201)!.json();
      const insert = () => pool.query('INSERT INTO photos (id, event_id, participant_id, storage_path) VALUES ($1,$2,$3,$4)', [randomUUID(), cameraEvent.id, guest.id, '/test']);
      const photoResults = await Promise.allSettled([insert(), insert()]);
      assert.equal(photoResults.filter(result => result.status === 'fulfilled').length, 1);
      assert.equal((await patch(`/admin/orders/${order.id}`, { payment_status: 'paid' })).status, 200);
      const payment = await pool.query<{ payment_status: string }>('SELECT payment_status FROM events WHERE id = $1', [cameraEvent.id]);
      assert.equal(payment.rows[0].payment_status, 'paid');

      await pool.query(`INSERT INTO orders (customer_name, address, email, phone, payment_method, total_php)
        SELECT 'Customer ' || lpad(n::text, 2, '0'), 'Address', 'test@example.test', '123', 'gcash', n * 100
        FROM generate_series(1, 21) n`);
      const adminGet = (query: string) => fetch(`${base}/admin/orders?${query}`, { headers: adminHeaders });
      const first = await (await adminGet('page=1&sort=customer&direction=asc')).json();
      const second = await (await adminGet('page=2&sort=customer&direction=asc')).json();
      assert.equal(first.total, 22);
      assert.equal(first.orders.length, 20);
      assert.equal(second.orders.length, 2);
      assert.deepEqual([...first.orders, ...second.orders].map((row: { customer_name: string }) => row.customer_name),
        [...Array.from({ length: 21 }, (_, i) => `Customer ${String(i + 1).padStart(2, '0')}`), 'Test customer']);
      const highest = await (await adminGet('sort=total&direction=desc')).json();
      assert.equal(highest.orders[0].total_php, 2100);
      assert.equal((await adminGet('sort=invalid&direction=asc')).status, 400);
      assert.equal((await adminGet('sort=date&direction=invalid')).status, 400);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await pool.end();
    }
  } finally {
    if (created) await setup.query(`DROP SCHEMA "${schema}" CASCADE`);
    await setup.end();
  }
});
