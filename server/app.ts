import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { existsSync, mkdirSync } from 'fs';
import { readFile } from 'fs/promises';
import { resolve } from 'path';
import pool from './db/index.js';
import type { WebsiteDocument } from './types.js';
import { invitationHtml } from './invitationHtml.js';
import eventsRouter from './routes/events.js';
import participantsRouter from './routes/participants.js';
import photosRouter from './routes/photos.js';
import hostsRouter from './routes/hosts.js';
import adminRouter from './routes/admin.js';
import websitesRouter, { publicWebsitesRouter } from './routes/websites.js';
import guestsRouter from './routes/guests.js';
import rsvpRouter, { publicRsvpRouter } from './routes/rsvp.js';
import seatingRouter from './routes/seating.js';
import { imageStream, isR2Storage, publicR2BaseUrl } from './storage.js';
import { adminPaymentSettingsRouter, publicPaymentSettingsRouter } from './routes/paymentSettings.js';
import { adminOrdersRouter, ordersRouter } from './routes/orders.js';

dotenv.config();

const app = express();
const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
const allowedOrigins = new Set((process.env.ALLOWED_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean));
const reservedInvitationPaths = new Set(['admin', 'api', 'assets', 'dashboard', 'e', 'host', 'login', 'uploads']);

app.set('trust proxy', 1);

app.use(cors((req, callback) => {
  const origin = req.get('origin');
  const sameOrigin = origin === `${req.protocol}://${req.get('host')}`;
  if (!origin || sameOrigin || allowedOrigins.has(origin)) return callback(null, { origin: true, credentials: true });
  return callback(new Error('Origin not allowed by CORS'));
}));
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// Multipart requests are parsed by the upload routes.
app.use((req, res, next) => {
  const contentType = req.headers['content-type'] || '';

  if (contentType.includes('multipart/form-data')) {
    return next();
  }

  express.json({ limit: '50mb' })(req, res, (error) => {
    if (error) return next(error);
    express.urlencoded({ extended: true, limit: '50mb' })(req, res, next);
  });
});

if (isR2Storage) {
  app.get<{ '0': string }>('/uploads/*', async (req, res) => {
    try {
      const { stream, contentType, contentLength, contentRange, acceptRanges } = await imageStream(`/${req.params['0']}`, req.headers.range);
      if (contentType) res.type(contentType);
      if (contentLength !== undefined) res.set('Content-Length', String(contentLength));
      if (acceptRanges) res.set('Accept-Ranges', acceptRanges);
      if (contentRange) {
        res.status(206);
        res.set('Content-Range', contentRange);
      }
      stream.on('error', error => {
        console.error('Error streaming image:', error);
        res.destroy(error);
      });
      stream.pipe(res);
    } catch (error) {
      console.error('Error fetching image:', error);
      const status = error instanceof Error && error.name === 'NoSuchKey' ? 404
        : error instanceof Error && error.name === 'InvalidRange' ? 416 : 500;
      res.status(status).json({ error: 'Could not load file' });
    }
  });
} else {
  if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });
  app.use('/uploads', express.static(UPLOAD_DIR));
}

app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`, {
    query: req.query,
    contentType: req.headers['content-type'],
    contentLength: req.headers['content-length'],
  });
  next();
});

app.use(async (req, res, next) => {
  const pathSlug = req.path.match(/^\/([a-z0-9-]{3,120})$/)?.[1];
  const slug = typeof req.query.invitation_slug === 'string'
    ? req.query.invitation_slug
    : pathSlug && !reservedInvitationPaths.has(pathSlug) ? pathSlug : undefined;
  if ((req.method !== 'GET' && req.method !== 'HEAD') || typeof slug !== 'string') return next();
  try {
    const template = await readFile(resolve(process.cwd(), 'dist', 'index.html'), 'utf8');
    if (!/^[a-z0-9-]{3,120}$/.test(slug)) return res.type('html').send(template);
    const result = await pool.query<{ event_id: string; event_name: string; published_document: WebsiteDocument }>(
      `SELECT website.event_id, event.name AS event_name, website.published_document
       FROM event_websites website JOIN events event ON event.id = website.event_id
       WHERE website.public_slug = $1 AND website.published_at IS NOT NULL AND event.is_active = TRUE`,
      [slug],
    );
    if (!result.rows.length) return res.type('html').send(template);
    const url = `${req.protocol}://${req.get('host')}/${slug}`;
    res.set('Cache-Control', 'no-store');
    return res.type('html').send(invitationHtml(template, result.rows[0].published_document, result.rows[0].event_name, result.rows[0].event_id, url, publicR2BaseUrl));
  } catch (error) {
    console.error('Error rendering invitation link preview:', error);
    return res.status(500).send('Could not load invitation');
  }
});

app.use('/api/hosts', hostsRouter);
app.use('/api/payment-settings', publicPaymentSettingsRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/admin/payment-settings', adminPaymentSettingsRouter);
app.use('/api/admin/orders', adminOrdersRouter);
app.use('/api/admin', adminRouter);
app.use('/api/events/:eventId', async (req, res, next) => {
  const website = /^\/(?:website|guests|guest-groups|rsvp(?:-settings|-links|-verification-requests)?|seating)(?:\/|$)/i.test(req.path);
  const camera = /^\/(?:photos(?:-json|-test)?|participants|camera-settings)(?:\/|$)/i.test(req.path);
  if (!website && !camera) return next();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.eventId)) {
    return res.status(400).json({ error: 'Invalid event ID' });
  }
  try {
    const result = await pool.query<{ package_type: string | null }>('SELECT package_type FROM events WHERE id = $1 AND is_active = TRUE', [req.params.eventId]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Event not found' });
    const type = result.rows[0].package_type;
    if ((website && type === 'camera') || (camera && type === 'website')) {
      return res.status(403).json({ error: 'This feature is not included in the event package' });
    }
    return next();
  } catch (error) { return next(error); }
});
app.use('/api/events', eventsRouter);
app.use('/api/events', websitesRouter);
app.use('/api/websites', publicWebsitesRouter);
app.use('/api/events', guestsRouter);
app.use('/api/events', rsvpRouter);
app.use('/api/events', seatingRouter);
app.use('/api/rsvp', publicRsvpRouter);
app.use('/api/events', participantsRouter);
app.use('/api/events', photosRouter);
app.use('/api/photos', photosRouter);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use((error: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Server Error]', {
    error: error.message,
    stack: error.stack,
    path: req.path,
    method: req.method,
  });

  res.status(error.status || 500).json({
    error: error.message || 'Internal server error',
    path: req.path,
  });
});

export default app;