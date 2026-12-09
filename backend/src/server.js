import { loadConfig } from './config.js';
import { createPool, initSchema } from './db.js';
import { createApp } from './app.js';

const config = loadConfig();
const log = (o) => console.log(JSON.stringify({ time: new Date().toISOString(), ...o }));

const pool = await createPool(config);
await initSchema(pool);
log({ level: 'info', msg: 'database ready' });

const app = createApp({ pool, config });
const server = app.listen(config.port, () => log({ level: 'info', msg: `listening on ${config.port}` }));

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log({ level: 'info', msg: `${signal} received, shutting down` });
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
  server.closeIdleConnections?.();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
