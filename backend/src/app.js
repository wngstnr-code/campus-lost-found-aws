import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { loadConfig } from './config.js';
import { createStorage, CONTENT_TYPES } from './storage.js';
import { getInstanceInfo } from './instance.js';
import { createSchema, idSchema, listQuerySchema, presignSchema, updateSchema } from './schemas.js';

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function tokenMatches(token, storedHash) {
  const a = Buffer.from(sha256(token), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new HttpError(
      400,
      'Validation failed',
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return r.data;
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createApp({ pool, config = loadConfig(), storage = createStorage(config) } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      console.log(
        JSON.stringify({
          time: new Date().toISOString(),
          method: req.method,
          path: req.originalUrl.split('?')[0],
          status: res.statusCode,
          ms: Math.round(ms * 10) / 10,
        }),
      );
    });
    next();
  });

  const connectSrc = ["'self'", 'https://*.amazonaws.com'];
  if (config.corsOrigin) connectSrc.push(config.corsOrigin);
  app.use(
    helmet({
      strictTransportSecurity: false,
      crossOriginResourcePolicy: { policy: config.corsOrigin ? 'cross-origin' : 'same-origin' },
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'script-src': ["'self'", "'unsafe-inline'"],
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'blob:', 'https://*.amazonaws.com'],
          'connect-src': connectSrc,
          'form-action': ["'self'", 'https://*.amazonaws.com'],
          'upgrade-insecure-requests': null,
        },
      },
    }),
  );

  if (config.corsOrigin) {
    app.use('/api', (req, res, next) => {
      res.set('Access-Control-Allow-Origin', config.corsOrigin);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'Content-Type, X-Edit-Token');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      next();
    });
  }

  const api = express.Router();

  // Before rate limiters and no DB access: used by ALB health check
  api.get('/health', (req, res) => res.json({ status: 'ok' }));

  const limitHandler = (req, res) => res.status(429).json({ error: 'Too many requests' });
  api.use(
    rateLimit({
      windowMs: 60_000,
      limit: config.rateLimitGlobal,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: limitHandler,
    }),
  );
  const writeLimiter = rateLimit({
    windowMs: 60_000,
    limit: config.rateLimitWrite,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: limitHandler,
  });
  api.use((req, res, next) => (['POST', 'PUT', 'DELETE'].includes(req.method) ? writeLimiter(req, res, next) : next()));

  api.use(express.json({ limit: '100kb' }));

  api.get(
    '/health/ready',
    wrap(async (req, res) => {
      try {
        await pool.query('SELECT 1');
        res.json({ status: 'ok', db: 'ok' });
      } catch {
        res.status(503).json({ status: 'degraded', db: 'error' });
      }
    }),
  );

  api.get('/instance', wrap(async (req, res) => res.json(await getInstanceInfo())));

  const toItem = async (row) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    location: row.location,
    contact: row.contact,
    status: row.status,
    photoUrl: row.photo_key ? await storage.signedGetUrl(row.photo_key) : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  });

  const COLS = 'id, type, title, description, location, contact, photo_key, status, edit_token_hash, created_at, updated_at';

  api.get(
    '/items',
    wrap(async (req, res) => {
      const { type, status, q, limit, offset } = parse(listQuerySchema, req.query);
      const where = [];
      const params = [];
      if (type) { params.push(type); where.push(`type = $${params.length}`); }
      if (status) { params.push(status); where.push(`status = $${params.length}`); }
      if (q && q.trim()) {
        params.push(`%${q.trim().replace(/[\\%_]/g, '\\$&')}%`);
        const n = params.length;
        where.push(`(title ILIKE $${n} OR description ILIKE $${n} OR location ILIKE $${n})`);
      }
      const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const total = await pool.query(`SELECT count(*)::int AS n FROM items ${w}`, params);
      const rows = await pool.query(
        `SELECT ${COLS} FROM items ${w} ORDER BY created_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      );
      res.json({ items: await Promise.all(rows.rows.map(toItem)), total: total.rows[0].n });
    }),
  );

  const loadItem = async (rawId) => {
    const parsed = idSchema.safeParse(rawId);
    if (!parsed.success) throw new HttpError(400, 'Invalid id');
    const id = parsed.data;
    const r = await pool.query(`SELECT ${COLS} FROM items WHERE id = $1`, [id]);
    if (!r.rowCount) throw new HttpError(404, 'Item not found');
    return r.rows[0];
  };

  const authorize = (req, row) => {
    const token = req.get('X-Edit-Token');
    if (!token) throw new HttpError(401, 'Edit token required');
    if (!tokenMatches(token, row.edit_token_hash)) throw new HttpError(403, 'Invalid edit token');
  };

  api.get('/items/:id', wrap(async (req, res) => res.json(await toItem(await loadItem(req.params.id)))));

  api.post(
    '/items',
    wrap(async (req, res) => {
      const d = parse(createSchema, req.body);
      const editToken = crypto.randomBytes(32).toString('hex');
      const r = await pool.query(
        `INSERT INTO items (type, title, description, location, contact, photo_key, edit_token_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${COLS}`,
        [d.type, d.title, d.description ?? '', d.location, d.contact, d.photoKey ?? null, sha256(editToken)],
      );
      res.status(201).json({ item: await toItem(r.rows[0]), editToken });
    }),
  );

  const FIELD_COLS = {
    title: 'title', description: 'description', location: 'location',
    contact: 'contact', status: 'status', photoKey: 'photo_key',
  };

  api.put(
    '/items/:id',
    wrap(async (req, res) => {
      const row = await loadItem(req.params.id);
      authorize(req, row);
      const d = parse(updateSchema, req.body);
      const sets = [];
      const params = [];
      for (const [k, col] of Object.entries(FIELD_COLS)) {
        if (d[k] !== undefined) {
          params.push(d[k]);
          sets.push(`${col} = $${params.length}`);
        }
      }
      if (!sets.length) throw new HttpError(400, 'No fields to update');
      params.push(row.id);
      const r = await pool.query(
        `UPDATE items SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length} RETURNING ${COLS}`,
        params,
      );
      if (d.photoKey !== undefined && row.photo_key && row.photo_key !== d.photoKey) {
        await storage.deleteObject(row.photo_key);
      }
      res.json(await toItem(r.rows[0]));
    }),
  );

  api.delete(
    '/items/:id',
    wrap(async (req, res) => {
      const row = await loadItem(req.params.id);
      authorize(req, row);
      await pool.query('DELETE FROM items WHERE id = $1', [row.id]);
      if (row.photo_key) await storage.deleteObject(row.photo_key);
      res.status(204).end();
    }),
  );

  api.post(
    '/uploads/presign',
    wrap(async (req, res) => {
      const { contentType } = parse(presignSchema, req.body);
      if (!CONTENT_TYPES.includes(contentType)) {
        throw new HttpError(400, 'Unsupported content type', [{ path: 'contentType', message: `Must be one of ${CONTENT_TYPES.join(', ')}` }]);
      }
      if (!storage.enabled) throw new HttpError(503, 'Upload storage is not configured');
      res.json(await storage.presignUpload(contentType));
    }),
  );

  api.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use('/api', api);

  if (fs.existsSync(config.staticDir)) {
    const staticRoot = path.resolve(config.staticDir);
    app.get(/^\/[a-z0-9-]+$/i, (req, res, next) => {
      const page = path.join(staticRoot, `${req.path.slice(1)}.html`);
      if (fs.existsSync(page)) return res.sendFile(page);
      next();
    });
    app.use(express.static(staticRoot, { extensions: ['html'], redirect: false }));
  }
  const notFoundPage = path.join(config.staticDir, '404.html');
  app.use((req, res) => {
    if (fs.existsSync(notFoundPage)) return res.status(404).sendFile(notFoundPage);
    res.status(404).type('text/plain').send('404 Not Found');
  });

  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode;
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
    if (status >= 400 && status < 500) return res.status(status).json({ error: err.message });
    console.error(JSON.stringify({ level: 'error', msg: 'unhandled error', error: err.message, ...(config.isProd ? {} : { stack: err.stack }) }));
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
