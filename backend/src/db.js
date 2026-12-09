import fs from 'node:fs';
import pg from 'pg';
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';

export async function resolveCredentials(config) {
  const { secretArn, user, password } = config.db;
  if (secretArn) {
    const sm = new SecretsManagerClient({ region: config.awsRegion });
    const res = await sm.send(new GetSecretValueCommand({ SecretId: secretArn }));
    const parsed = JSON.parse(res.SecretString);
    return { user: parsed.username, password: parsed.password };
  }
  return { user, password };
}

export async function createPool(config) {
  const { user, password } = await resolveCredentials(config);
  const { host, port, database, ssl, sslCa } = config.db;
  let sslOpt = false;
  if (ssl) {
    sslOpt = sslCa
      ? { ca: fs.readFileSync(sslCa), rejectUnauthorized: true }
      : { rejectUnauthorized: false };
  }
  const pool = new pg.Pool({
    host, port, database, user, password, ssl: sslOpt,
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });
  pool.on('error', (err) => console.error(JSON.stringify({ level: 'error', msg: 'pg pool error', error: err.message })));
  return pool;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('lost','found')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL,
  contact TEXT NOT NULL,
  photo_key TEXT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  edit_token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_items_created_at ON items (created_at DESC);
`;

export async function initSchema(pool, { retries = 10, delayMs = 3000 } = {}) {
  let lastErr;
  for (let i = 1; i <= retries; i++) {
    try {
      await pool.query('SELECT 1');
      await pool.query(SCHEMA);
      return;
    } catch (err) {
      lastErr = err;
      console.error(JSON.stringify({ level: 'warn', msg: `db init attempt ${i}/${retries} failed`, error: err.message }));
      if (i < retries) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}
