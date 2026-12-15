import { json, pool, rows, update } from '../db';
import { stayFee } from '../billing';

/**
 * Runs when the server starts (safe to run again and again):
 * 1. adds the `billed_days` column used for billing again by hand,
 * 2. moves every vehicle and payment to its session (8 PM to 1 PM the next day, see days.ts); older records were grouped
 *    by the earlier 18-hour days,
 * 3. gives every vehicle that is parked right now the days it already owes, so that from now on a new day is only
 *    added when staff bill it (nothing is billed automatically any more).
 */
export async function migrate() {
  await pool.query('alter table sessions add column if not exists billed_days integer');
  await pool.query('alter table monthly_plates add column if not exists owner_phone text');
  await pool.query("alter table monthly_plates add column if not exists bills jsonb not null default '{}'::jsonb");
  const off = Number(process.env.TZ_OFFSET_HOURS ?? 3);
  await pool.query(
    `update sessions s set day_start = x.d
     from (select id, ((date_trunc('day', (entry_at at time zone 'UTC') + ($1::numeric * interval '1 hour') - interval '13 hours')
                        + interval '20 hours' - ($1::numeric * interval '1 hour')) at time zone 'UTC') as d from sessions) x
     where s.id = x.id and s.day_start is distinct from x.d`, [off]);
  // One-time update of the records that were already there, so they follow the same rules as new ones: every payment
  // counts in the session it was received in (a debt paid later counts when it was paid, not on the day it came from).
  await pool.query('create table if not exists app_migrations (name text primary key, ran_at timestamptz not null default now())');
  const done = await rows(`select 1 from app_migrations where name = 'payments_by_receipt_v1'`);
  if (!done.length) {
    await pool.query(
      `update payments p set day_start = case when p.kind = 'later' then greatest(s.day_start,
         ((date_trunc('day', (p.at at time zone 'UTC') + ($1::numeric * interval '1 hour') - interval '13 hours')
           + interval '20 hours' - ($1::numeric * interval '1 hour')) at time zone 'UTC')) else s.day_start end
       from sessions s where s.id = p.session_id`, [off]);
    // the payment list stored on each vehicle gets the same session for those payments (the phones read it)
    const moved = await rows(
      `select p.session_id, p.amount, p.at, p.day_start, s.payments from payments p join sessions s on s.id = p.session_id
       where p.kind = 'later' and p.day_start is distinct from s.day_start`);
    const bySession = new Map<string, any[]>();
    for (const m of moved) (bySession.get(m.session_id) ?? bySession.set(m.session_id, []).get(m.session_id)!).push(m);
    for (const [id, list] of bySession) {
      const entries: any[] = (list[0].payments ?? []).map((e: any) => ({ ...e }));
      for (const m of list) {
        const e = entries.find((x) => x.dayStart === undefined && x.amount === m.amount && new Date(x.at).getTime() === (m.at as Date).getTime());
        if (e) e.dayStart = (m.day_start as Date).toISOString();
      }
      await update('sessions', 'id', id, { payments: json(entries) });
    }
    await pool.query(`insert into app_migrations (name) values ('payments_by_receipt_v1') on conflict do nothing`);
    console.log(`Update: ${moved.length} earlier debt payment(s) moved to the session they were received in`);
  }
  // any payment still under an old 18-hour day (not on a session start) moves to its vehicle's session
  await pool.query(
    `update payments p set day_start = s.day_start from sessions s
     where s.id = p.session_id
       and (p.day_start is null or mod(floor(extract(epoch from p.day_start) + $1::numeric * 3600)::bigint, 86400) <> 72000)`, [off]);
  const parked = await rows(
    `select id, entry_at, size, rates from sessions where status = 'parked' and billed_days is null and monthly = false and parking_type = 'standard'`);
  for (const s of parked) {
    const days = stayFee((s.entry_at as Date).getTime(), Date.now(), s.size, s.rates, 'standard', false).blocks;
    await update('sessions', 'id', s.id, { billed_days: Math.max(1, days) });
  }
  if (parked.length) console.log(`Billing: froze ${parked.length} parked vehicle(s) at the days they already owe`);
}
