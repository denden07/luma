import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import pool from '../db/index.js';
import { requireAdmin, requireCsrf } from '../middleware/adminAuth.js';

export const publicPaymentSettingsRouter = Router();
export const adminPaymentSettingsRouter = Router();
const qrUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
const columns = { gcash: 'gcash_qr', maya: 'maya_qr' } as const;
type QrType = keyof typeof columns;
const isQrType = (value: string): value is QrType => value === 'gcash' || value === 'maya';

async function getSettings() {
  const result = await pool.query(
    `SELECT proof_email, proof_facebook, gcash_details, maya_details, bank_details,
      gcash_qr IS NOT NULL AS has_gcash_qr, maya_qr IS NOT NULL AS has_maya_qr,
      updated_at FROM payment_settings WHERE id = TRUE`,
  );
  if (!result.rows[0]) throw new Error('Payment settings are missing; run database migrations');
  return result.rows[0];
}

publicPaymentSettingsRouter.get('/', async (_req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    return res.json(await getSettings());
  } catch (error) { return next(error); }
});

publicPaymentSettingsRouter.get('/qr/:type', async (req, res, next) => {
  if (!isQrType(req.params.type)) return res.status(404).end();
  try {
    const result = await pool.query<{ image: Buffer | null }>(
      `SELECT ${columns[req.params.type]} AS image FROM payment_settings WHERE id = TRUE`,
    );
    const image = result.rows[0]?.image;
    if (!image) return res.status(404).end();
    res.set('Cache-Control', 'no-store');
    return res.type('image/png').send(image);
  } catch (error) { return next(error); }
});

adminPaymentSettingsRouter.get('/', requireAdmin, async (_req, res, next) => {
  try { return res.json(await getSettings()); } catch (error) { return next(error); }
});

adminPaymentSettingsRouter.put('/', requireAdmin, requireCsrf, async (req, res, next) => {
  const { proof_email: email, proof_facebook: facebook, gcash_details: gcash, maya_details: maya, bank_details: bank } = req.body;
  if (![email, facebook, gcash, maya, bank].every(value => typeof value === 'string')) {
    return res.status(400).json({ error: 'Payment settings must be text' });
  }
  if (email.length > 255 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      facebook.length > 2048 || gcash.length > 2000 || maya.length > 2000 || bank.length > 2000) {
    return res.status(400).json({ error: 'Check the email and payment details' });
  }
  if (facebook) {
    try {
      const url = new URL(facebook);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid URL');
    } catch { return res.status(400).json({ error: 'Enter a valid HTTPS Facebook link' }); }
  }
  try {
    await pool.query(
      `UPDATE payment_settings SET proof_email = $1, proof_facebook = $2, gcash_details = $3,
       maya_details = $4, bank_details = $5, updated_at = NOW() WHERE id = TRUE`,
      [email.trim(), facebook.trim(), gcash.trim(), maya.trim(), bank.trim()],
    );
    return res.json(await getSettings());
  } catch (error) { return next(error); }
});

adminPaymentSettingsRouter.post('/qr/:type', requireAdmin, requireCsrf, qrUpload.single('qr'), async (req, res, next) => {
  if (!isQrType(req.params.type)) return res.status(404).end();
  if (!req.file || !['image/png', 'image/jpeg', 'image/webp'].includes(req.file.mimetype)) {
    return res.status(400).json({ error: 'Choose a PNG, JPEG, or WebP QR image' });
  }
  let image: Buffer;
  try {
    const source = sharp(req.file.buffer, { limitInputPixels: 16_000_000 });
    const metadata = await source.metadata();
    if (!metadata.width || !metadata.height || metadata.width > 4000 || metadata.height > 4000 ||
        !['png', 'jpeg', 'webp'].includes(metadata.format ?? '')) {
      return res.status(400).json({ error: 'Invalid QR image' });
    }
    image = await source.png().toBuffer();
    if (image.length > 4 * 1024 * 1024) return res.status(400).json({ error: 'QR image is too large after processing' });
  } catch {
    return res.status(400).json({ error: 'Could not read the QR image' });
  }
  try {
    await pool.query(`UPDATE payment_settings SET ${columns[req.params.type]} = $1, updated_at = NOW() WHERE id = TRUE`, [image]);
    return res.json(await getSettings());
  } catch (error) { return next(error); }
});

adminPaymentSettingsRouter.delete('/qr/:type', requireAdmin, requireCsrf, async (req, res, next) => {
  if (!isQrType(req.params.type)) return res.status(404).end();
  try {
    await pool.query(`UPDATE payment_settings SET ${columns[req.params.type]} = NULL, updated_at = NOW() WHERE id = TRUE`);
    return res.json(await getSettings());
  } catch (error) { return next(error); }
});
