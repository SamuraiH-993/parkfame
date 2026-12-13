import { pool, rows, update } from '../db';
import { stayFee } from '../billing';

/**
 * Runs when the server starts (safe to run again and again):
 * 1. adds the `billed_days` column used for billing again by hand,
 * 2. gives every vehicle that is parked right now the days it already owes, so that from now on a new day is only
 *    added when staff bill it (nothing is billed automatically any more).
 */
export async function migrate() {
  await pool.query('alter table sessions add column if not exists billed_days integer');
  await pool.query('alter table monthly_plates add column if not exists owner_phone text');
  await pool.query("alter table monthly_plates add column if not exists bills jsonb not null default '{}'::jsonb");
  const parked = await rows(
    `select id, entry_at, size, rates from sessions where status = 'parked' and billed_days is null and monthly = false and parking_type = 'standard'`);
  for (const s of parked) {
    const days = stayFee((s.entry_at as Date).getTime(), Date.now(), s.size, s.rates, 'standard', false).blocks;
    await update('sessions', 'id', s.id, { billed_days: Math.max(1, days) });
  }
  if (parked.length) console.log(`Billing: froze ${parked.length} parked vehicle(s) at the days they already owe`);
}
