/**
 * Env-gated Postgres persistence for the backend's in-memory stores
 * (contributor profiles, application comments, email preferences,
 * contributions, recurring pledges, impact updates, retro nominations,
 * dependency splits).
 *
 * How it works:
 * - If DATABASE_URL is set on the backend, each store's snapshot is kept
 *   as JSONB in a single auto-created `fundflow_kv` table, loaded on
 *   startup and written through on every change. Records then survive
 *   backend restarts/redeploys.
 * - If DATABASE_URL is not set, everything behaves exactly as before:
 *   in-memory only, resetting on restart. The demo keeps working.
 * - If the database is unreachable, the backend logs the error and
 *   falls back to in-memory instead of crashing.
 *
 * `pg` is already a backend dependency. It is loaded with require()
 * and typed as any so the build does not need @types/pg.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Pool } = require('pg');

type Hydrate = (snapshot: unknown) => void;

const hydrators = new Map<string, Hydrate>();
let pool: any = null;
let ready = false;
let initStarted = false;

export function storageMode(): 'postgres' | 'memory' {
  return ready ? 'postgres' : 'memory';
}

/** Services call this at import time to receive their saved snapshot. */
export function registerStore(name: string, hydrate: Hydrate): void {
  hydrators.set(name, hydrate);
}

/** Fire-and-forget write-through. No-op unless Postgres is connected. */
const writeChains = new Map<string, Promise<void>>();

export function persistStore(name: string, snapshot: unknown): void {
  if (!ready || !pool) return;
  // Serialize writes per store so a slow earlier snapshot can never
  // land after (and overwrite) a newer one. The snapshot is stringified
  // now, at call time, not when the queued write runs.
  const value = JSON.stringify(snapshot);
  const previous = writeChains.get(name) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(() =>
      pool.query(
        `INSERT INTO fundflow_kv (key, value, updated_at)
         VALUES ($1, $2::jsonb, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [name, value]
      )
    )
    .then(() => undefined)
    .catch((e: unknown) => console.error(`Persisting store "${name}" failed:`, e));
  writeChains.set(name, next);
}

/**
 * Connect (if DATABASE_URL is set), create the table, and hydrate all
 * registered stores. Safe to call once at startup; never throws.
 */
export async function initPersistence(): Promise<void> {
  if (initStarted) return;
  initStarted = true;
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.log('DATABASE_URL not set: using in-memory storage (resets on restart).');
    return;
  }
  try {
    const needsSsl = !/localhost|127\.0\.0\.1/.test(url);
    pool = new Pool({
      connectionString: url,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      max: 5,
      connectionTimeoutMillis: 10000,
    });
    pool.on('error', (e: unknown) => console.error('Postgres pool error:', e));
    await pool.query(
      `CREATE TABLE IF NOT EXISTS fundflow_kv (
         key TEXT PRIMARY KEY,
         value JSONB NOT NULL,
         updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`
    );
    const { rows } = await pool.query('SELECT key, value FROM fundflow_kv');
    for (const row of rows) {
      const hydrate = hydrators.get(row.key);
      if (!hydrate) continue;
      try {
        hydrate(row.value);
      } catch (e) {
        console.error(`Hydrating store "${row.key}" failed:`, e);
      }
    }
    ready = true;
    console.log('Postgres persistence enabled (DATABASE_URL set).');
  } catch (e) {
    console.error('Postgres persistence unavailable, falling back to in-memory:', e);
    ready = false;
    try {
      await pool?.end();
    } catch {
      /* ignore */
    }
    pool = null;
  }
}
