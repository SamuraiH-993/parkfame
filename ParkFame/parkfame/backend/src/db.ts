import 'dotenv/config';
import { Pool, PoolClient } from 'pg';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL env var is missing (the Supabase connection string)');

export const pool = new Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
  max: Number(process.env.DB_POOL_MAX ?? 5),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});
pool.on('error', (e) => console.error('Idle database client error:', e.message));

/** Anything that can run a query: the pool, or one client inside a transaction. */
export interface Db { query(text: string, params?: any[]): Promise<{ rows: any[] }> }

export async function rows<T = any>(sql: string, params: unknown[] = [], c: Db = pool): Promise<T[]> {
  return (await c.query(sql, params as any[])).rows as T[];
}
export async function row<T = any>(sql: string, params: unknown[] = [], c: Db = pool): Promise<T | null> {
  return (await rows<T>(sql, params, c))[0] ?? null;
}

/** Runs `fn` in one transaction: everything is saved together, or (if anything throws) nothing is. */
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    try { await c.query('rollback'); } catch { /* connection already gone */ }
    throw e;
  } finally {
    c.release();
  }
}

/** UPDATE helper. Keys are COLUMN names written in our own code (never user input). jsonb values must be JSON.stringify'd. */
export async function update(table: string, idCol: string, id: string, fields: Record<string, unknown>, c: Db = pool) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  await c.query(`update ${table} set ${sets} where ${idCol} = $1`, [id, ...keys.map((k) => fields[k])]);
}

export const json = (v: unknown) => JSON.stringify(v);
export const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === '23505';
