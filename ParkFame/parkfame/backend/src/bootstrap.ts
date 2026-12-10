import { createAuthUser, findAuthUidByEmail } from './supabase';
import { pool, row } from './db';
import { defaultRates } from './billing';
import { json } from './db';

export async function ensureAdmin(email: string, password: string, name = 'ParkFame Admin') {
  const uid = (await findAuthUidByEmail(email)) ?? (await createAuthUser(email, password, name));
  await pool.query(
    `insert into users (uid, name, email, role, lot_id, active) values ($1,$2,$3,'admin',null,true)
     on conflict (uid) do update set name = excluded.name, email = excluded.email, role = 'admin', lot_id = null, active = true`,
    [uid, name, email],
  );
  const anyLot = await row('select id from lots limit 1');
  if (!anyLot) {
    await pool.query(
      `insert into lots (name, address, capacity, active, rates) values ('Main Parking','Kampala',100,true,$1::jsonb)`,
      [json(defaultRates())],
    );
  }
}

/** If BOOTSTRAP_ADMIN_EMAIL/PASSWORD are set and no admin exists yet, create the first admin on startup. */
export async function bootstrapFromEnv() {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!email || !password) return;
  const existing = await row(`select uid from users where role = 'admin' limit 1`);
  if (existing) return;
  await ensureAdmin(email, password, process.env.BOOTSTRAP_ADMIN_NAME ?? 'ParkFame Admin');
  console.log(`First admin created: ${email}. Remove BOOTSTRAP_ADMIN_* env vars now.`);
}
