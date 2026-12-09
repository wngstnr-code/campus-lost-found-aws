# Campus Lost & Found - Backend

Express 5 API (Node.js 22+, ESM).

## Run locally

```bash
docker compose -f ../docker-compose.yml up -d     # Postgres 16 on :5432
npm install
DB_HOST=localhost DB_USER=postgres DB_PASSWORD=postgres DB_NAME=lostfound npm start
curl localhost:3000/api/health
```

Config is read from environment variables (see `.env.example`; load with `node --env-file=.env src/server.js`). With `DB_PASSWORD_PARAM` set,
the DB password is read from an SSM Parameter Store SecureString; otherwise `DB_PASSWORD`.
Leave `S3_BUCKET` empty to disable photo upload (503).

## Test

Needs a real PostgreSQL reachable via `DB_*` env vars (tests create/truncate table `items`):

```bash
DB_HOST=localhost DB_PORT=5432 DB_USER=postgres DB_PASSWORD=postgres DB_NAME=lostfound npm test
```
