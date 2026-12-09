import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const int = (v, d) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : d;
};

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const dbSsl =
    env.DB_SSL !== undefined && env.DB_SSL !== ''
      ? ['true', '1', 'yes'].includes(env.DB_SSL.toLowerCase())
      : nodeEnv === 'production';
  return {
    port: int(env.PORT, 3000),
    nodeEnv,
    isProd: nodeEnv === 'production',
    awsRegion: env.AWS_REGION || 'us-east-1',
    db: {
      host: env.DB_HOST || 'localhost',
      port: int(env.DB_PORT, 5432),
      database: env.DB_NAME || 'lostfound',
      passwordParam: env.DB_PASSWORD_PARAM || '',
      user: env.DB_USER || undefined,
      password: env.DB_PASSWORD || undefined,
      ssl: dbSsl,
      sslCa: env.DB_SSL_CA || '',
    },
    s3Bucket: env.S3_BUCKET || '',
    staticDir: path.resolve(backendDir, env.STATIC_DIR || '../frontend/out'),
    corsOrigin: env.CORS_ORIGIN || '',
    rateLimitWrite: int(env.RATE_LIMIT_WRITE, 20),
    rateLimitGlobal: int(env.RATE_LIMIT_GLOBAL, 300),
  };
}
