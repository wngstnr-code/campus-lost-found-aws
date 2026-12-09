import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { createPool, initSchema } from '../src/db.js';

const baseEnv = { ...process.env, NODE_ENV: 'test', S3_BUCKET: '', CORS_ORIGIN: '', RATE_LIMIT_WRITE: '1000', RATE_LIMIT_GLOBAL: '10000', DB_SSL: 'false' };
const valid = { type: 'lost', title: 'Dompet coklat', description: 'Hilang di kantin', location: 'Kantin Teknik', contact: 'wa 0812' };

let pool;
let app;
before(async () => {
  const config = loadConfig(baseEnv);
  pool = await createPool(config);
  await initSchema(pool, { retries: 3, delayMs: 500 });
  app = createApp({ pool, config });
});
after(async () => { await pool.end(); });
beforeEach(async () => { await pool.query('TRUNCATE items RESTART IDENTITY'); });

const create = async (over = {}) => (await request(app).post('/api/items').send({ ...valid, ...over })).body;

describe('health', () => {
  it('liveness and readiness', async () => {
    const a = await request(app).get('/api/health');
    assert.equal(a.status, 200); assert.deepEqual(a.body, { status: 'ok' });
    const b = await request(app).get('/api/health/ready');
    assert.equal(b.status, 200); assert.deepEqual(b.body, { status: 'ok', db: 'ok' });
  });
  it('instance returns local outside EC2', async () => {
    const r = await request(app).get('/api/instance');
    assert.equal(r.status, 200);
    assert.equal(r.body.instanceId, 'local');
  });
  it('security headers: no HSTS, no upgrade-insecure-requests', async () => {
    const r = await request(app).get('/api/health');
    assert.equal(r.headers['strict-transport-security'], undefined);
    assert.ok(!r.headers['content-security-policy'].includes('upgrade-insecure-requests'));
    assert.match(r.headers['content-security-policy'], /script-src 'self' 'unsafe-inline'/);
  });
});

describe('items', () => {
  it('creates item with 64-hex token and no hash', async () => {
    const r = await request(app).post('/api/items').send(valid);
    assert.equal(r.status, 201);
    assert.match(r.body.editToken, /^[a-f0-9]{64}$/);
    assert.equal(r.body.item.photoUrl, null);
    assert.equal(r.body.item.status, 'open');
    assert.ok(!JSON.stringify(r.body).includes('edit_token_hash'));
    assert.ok(!('edit_token_hash' in r.body.item));
  });
  it('lists with filters and q', async () => {
    await create();
    await create({ type: 'found', title: 'Kunci motor', location: 'Parkiran', description: '100% asli' });
    const all = await request(app).get('/api/items');
    assert.equal(all.body.total, 2);
    assert.equal(all.body.items[0].title, 'Kunci motor');
    assert.equal((await request(app).get('/api/items?type=lost')).body.total, 1);
    assert.equal((await request(app).get('/api/items?status=resolved')).body.total, 0);
    assert.equal((await request(app).get('/api/items?q=parkiran')).body.total, 1);
    assert.equal((await request(app).get('/api/items?q=%25')).body.total, 1);
    assert.equal((await request(app).get('/api/items?limit=1&offset=1')).body.items.length, 1);
    assert.equal((await request(app).get('/api/items?limit=1000')).status, 400);
    assert.equal((await request(app).get('/api/items?type=bogus')).status, 400);
  });
  it('get 200, 404 and 400', async () => {
    const { item } = await create();
    assert.equal((await request(app).get(`/api/items/${item.id}`)).status, 200);
    assert.equal((await request(app).get('/api/items/9999')).status, 404);
    assert.equal((await request(app).get('/api/items/abc')).status, 400);
  });
  it('PUT: 404 before token, 401, 403, 200', async () => {
    const { item, editToken } = await create();
    assert.equal((await request(app).put('/api/items/9999').send({ title: 'abc' })).status, 404);
    assert.equal((await request(app).put(`/api/items/${item.id}`).send({ status: 'resolved' })).status, 401);
    assert.equal((await request(app).put(`/api/items/${item.id}`).set('X-Edit-Token', 'wrong').send({ status: 'resolved' })).status, 403);
    const ok = await request(app).put(`/api/items/${item.id}`).set('X-Edit-Token', editToken).send({ status: 'resolved', title: 'Baru ya' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.status, 'resolved');
    assert.equal(ok.body.title, 'Baru ya');
    const bad = await request(app).put(`/api/items/${item.id}`).set('X-Edit-Token', editToken).send({ type: 'found' });
    assert.equal(bad.status, 400);
  });
  it('DELETE: 401, 403, 204 then 404', async () => {
    const { item, editToken } = await create();
    assert.equal((await request(app).delete(`/api/items/${item.id}`)).status, 401);
    assert.equal((await request(app).delete(`/api/items/${item.id}`).set('X-Edit-Token', 'x')).status, 403);
    assert.equal((await request(app).delete(`/api/items/${item.id}`).set('X-Edit-Token', editToken)).status, 204);
    assert.equal((await request(app).delete(`/api/items/${item.id}`).set('X-Edit-Token', editToken)).status, 404);
    assert.equal((await request(app).get(`/api/items/${item.id}`)).status, 404);
  });
  it('validation errors', async () => {
    const extra = await request(app).post('/api/items').send({ ...valid, admin: true });
    assert.equal(extra.status, 400);
    assert.ok(Array.isArray(extra.body.details));
    assert.equal((await request(app).post('/api/items').send({ ...valid, type: 'stolen' })).status, 400);
    assert.equal((await request(app).post('/api/items').send({ ...valid, title: 'ab' })).status, 400);
    assert.equal((await request(app).post('/api/items').send({ ...valid, photoKey: '../etc/passwd' })).status, 400);
    const ok = await request(app).post('/api/items').send({ ...valid, photoKey: 'uploads/123e4567-e89b-12d3-a456-426614174000.png' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.item.photoUrl, null); // S3 not configured
  });
  it('malformed JSON gives 400 JSON', async () => {
    const r = await request(app).post('/api/items').set('Content-Type', 'application/json').send('{bad');
    assert.equal(r.status, 400);
    assert.match(r.headers['content-type'], /json/);
    assert.ok(r.body.error);
  });
  it('oversized body gives 413 JSON', async () => {
    const r = await request(app).post('/api/items').send({ ...valid, description: 'x'.repeat(200_000) });
    assert.equal(r.status, 413);
  });
});

describe('misc', () => {
  it('presign 503 without S3_BUCKET, 400 on bad type', async () => {
    assert.equal((await request(app).post('/api/uploads/presign').send({ contentType: 'image/png' })).status, 503);
    assert.equal((await request(app).post('/api/uploads/presign').send({ contentType: 'text/html' })).status, 400);
  });
  it('unknown /api route is JSON 404; non-API is 404', async () => {
    const a = await request(app).get('/api/nope');
    assert.equal(a.status, 404); assert.ok(a.body.error);
    assert.equal((await request(app).get('/nope')).status, 404);
  });
});

describe('rate limit', () => {
  it('429 JSON after RATE_LIMIT_WRITE writes; reads unaffected', async () => {
    const config = loadConfig({ ...baseEnv, RATE_LIMIT_WRITE: '2' });
    const a = createApp({ pool, config });
    assert.equal((await request(a).post('/api/items').send(valid)).status, 201);
    assert.equal((await request(a).post('/api/items').send(valid)).status, 201);
    const r = await request(a).post('/api/items').send(valid);
    assert.equal(r.status, 429);
    assert.ok(r.body.error);
    assert.equal((await request(a).get('/api/items')).status, 200);
  });
  it('429 on global limit', async () => {
    const config = loadConfig({ ...baseEnv, RATE_LIMIT_GLOBAL: '2' });
    const a = createApp({ pool, config });
    await request(a).get('/api/items'); await request(a).get('/api/items');
    assert.equal((await request(a).get('/api/items')).status, 429);
    assert.equal((await request(a).get('/api/health')).status, 200);
  });
});
