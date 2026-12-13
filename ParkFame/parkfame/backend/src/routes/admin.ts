import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { createAuthUser, deleteAuthUser, updateAuthUser } from '../supabase';
import { json, pool, row, rows, tx, update } from '../db';
import { applyFixedRates, defaultRates, sessionFee } from '../billing';
import { cached, clearCache } from '../lib/cache';
import { canAccessLot, forgetUser, isSuperAdmin, lotScope, requireAdmin, requireSuperAdmin } from '../middleware';
import { activityDto, asyncH, HttpError, logAdmin, serialize } from '../lib/util';

const r = Router();

const sizeRate = z.object({ label: z.string().min(1).max(40), ratePerBlock: z.number().min(0) });
const ratesSchema = z.object({
  currency: z.literal('UGX').default('UGX'),
  blockHours: z.number().int().min(1).max(168).default(18), // fixed by the server: a day is 18 hours
  graceMinutes: z.number().int().min(0).max(240).default(0), // fixed by the server: no grace period
  overstayHours: z.number().min(0).max(72).default(0),
  bikeLongStayDays: z.number().int().min(0).max(365).default(7),
  bikeLongStayBlockHours: z.number().int().min(1).max(168).default(24),
  sizes: z.object({ motorcycle: sizeRate, small: sizeRate }),
});
const lotSchema = z.object({
  name: z.string().min(2).max(80),
  address: z.string().max(160).default(''),
  capacity: z.number().int().min(1).max(100000),
  active: z.boolean().default(true),
  rates: ratesSchema,
});

/** Lots always go out with the fixed tariff applied, even if older rates are still stored. */
const lotDto = (l: any) => serialize({
  id: l.id, name: l.name, address: l.address, capacity: l.capacity, active: l.active,
  rates: l.rates ? applyFixedRates(l.rates) : l.rates, dayStart: l.day_start, createdAt: l.created_at, updatedAt: l.updated_at,
});

const userDto = (u: any) => serialize({
  uid: u.uid, name: u.name, email: u.email, role: u.role, lotId: u.lot_id ?? null, active: u.active, createdAt: u.created_at,
  ...(u.role === 'admin' ? { lotIds: u.lot_ids ?? null } : {}),
});

// ---- lots -----------------------------------------------------------------
r.get('/lots', asyncH(async (req, res) => {
  const u = req.user!;
  if (u.role === 'attendant') {
    if (!u.lotId) return res.json([]);
    const l = await row('select * from lots where id = $1', [u.lotId]);
    return res.json(l ? [lotDto(l)] : []);
  }
  const scope = lotScope(u);
  const list = scope
    ? await rows('select * from lots where id = any($1::text[]) order by created_at', [scope])
    : await rows('select * from lots order by created_at');
  res.json(list.map(lotDto));
}));

r.post('/lots', requireSuperAdmin, asyncH(async (req, res) => {
  const parsed = lotSchema.parse({ rates: defaultRates(), ...req.body });
  const body = { ...parsed, rates: applyFixedRates(parsed.rates) };
  const id = randomUUID();
  await pool.query(
    'insert into lots (id, name, address, capacity, active, rates) values ($1,$2,$3,$4,$5,$6::jsonb)',
    [id, body.name, body.address, body.capacity, body.active, json(body.rates)],
  );
  res.status(201).json({ id, ...body });
}));

r.put('/lots/:id', requireAdmin, asyncH(async (req, res) => {
  if (!canAccessLot(req.user!, req.params.id)) throw new HttpError(403, 'You do not manage that parking lot');
  const parsed = lotSchema.parse(req.body);
  const body = { ...parsed, rates: applyFixedRates(parsed.rates) };
  if (!(await row('select 1 from lots where id = $1', [req.params.id]))) throw new HttpError(404, 'Lot not found');
  await update('lots', 'id', req.params.id, {
    name: body.name, address: body.address, capacity: body.capacity, active: body.active, rates: json(body.rates), updated_at: new Date(),
  });
  res.json({ id: req.params.id, ...body });
}));

r.delete('/lots/:id', requireSuperAdmin, asyncH(async (req, res) => {
  const id = req.params.id;
  const force = req.query.force === 'true';
  const lot = await row('select * from lots where id = $1', [id]);
  if (!lot) throw new HttpError(404, 'Lot not found');
  if (!force) {
    const parked = await row(`select count(*)::int as n from sessions where lot_id = $1 and status = 'parked'`, [id]);
    if (parked.n > 0) throw new HttpError(409, `${parked.n} vehicle(s) are still parked in this lot. Check them out first, or delete the lot with everything in it.`);
    const staff = await row(`select count(*)::int as n from users where lot_id = $1 and role = 'attendant'`, [id]);
    if (staff.n > 0) throw new HttpError(409, 'This lot still has attendants. Move or delete them first, or delete the lot with everything in it.');
    // take the lot away from any lot admin who managed it
    await pool.query(`update users set lot_ids = array_remove(lot_ids, $1) where role = 'admin' and $1 = any(lot_ids)`, [id]);
    await pool.query('delete from lots where id = $1', [id]);
    await logAdmin(req.user!, `deleted parking lot ${lot.name} (past records are kept)`);
    return res.json({ ok: true });
  }
  // Super admin: delete the lot together with everything in it (vehicles, photos, payments, activity, monthly payers, attendants)
  const attendants = await rows(`select uid from users where lot_id = $1 and role = 'attendant'`, [id]);
  for (const a of attendants) { await deleteAuthUser(a.uid).catch(() => {}); forgetUser(a.uid); }
  await tx(async (c) => {
    await c.query(`update users set lot_ids = array_remove(lot_ids, $1) where role = 'admin' and $1 = any(lot_ids)`, [id]);
    await c.query('delete from payments where lot_id = $1', [id]);
    await c.query('delete from activity where lot_id = $1', [id]);
    await c.query('delete from monthly_plates where lot_id = $1', [id]);
    await c.query('delete from sessions where lot_id = $1', [id]); // photos go with them
    await c.query(`delete from users where lot_id = $1 and role = 'attendant'`, [id]);
    await c.query('delete from lots where id = $1', [id]);
  });
  clearCache();
  await logAdmin(req.user!, `deleted parking lot ${lot.name} with everything in it`);
  res.json({ ok: true });
}));

// ---- users (admins & attendants) ------------------------------------------
// Main admin (no lotIds): sees and manages everyone. Lot admin (lotIds set): only attendants of their own lots.
r.get('/users', requireAdmin, asyncH(async (req, res) => {
  const scope = lotScope(req.user!);
  const list = scope
    ? await rows(`select * from users where role = 'attendant' and lot_id = any($1::text[])`, [scope])
    : await rows('select * from users');
  res.json(list.map(userDto));
}));

r.post('/users', requireAdmin, asyncH(async (req, res) => {
  const b = z.object({
    name: z.string().min(2), email: z.string().email(), password: z.string().min(8),
    lotId: z.string().nullable().optional(), role: z.enum(['attendant', 'admin']).default('attendant'),
    // admins only: omit/null = main admin (all lots); array = lot admin limited to these lots
    lotIds: z.array(z.string()).min(1).nullable().optional(),
  }).parse(req.body);
  const me = req.user!;

  if (b.role === 'admin' && !isSuperAdmin(me)) throw new HttpError(403, 'Only a main administrator can create admins');
  if (b.role === 'attendant') {
    if (!b.lotId) throw new HttpError(400, 'Choose a parking lot for the attendant');
    if (!canAccessLot(me, b.lotId)) throw new HttpError(403, 'You do not manage that parking lot');
    if (!(await row('select 1 from lots where id = $1', [b.lotId]))) throw new HttpError(400, 'Parking lot not found');
  }
  if (b.role === 'admin' && b.lotIds) {
    const found = await rows('select id from lots where id = any($1::text[])', [b.lotIds]);
    if (found.length !== new Set(b.lotIds).size) throw new HttpError(400, 'One of the selected parking lots was not found');
  }

  const newUid = await createAuthUser(b.email, b.password, b.name);
  try {
    await pool.query(
      `insert into users (uid, name, email, role, lot_id, lot_ids, active) values ($1,$2,$3,$4,$5,$6,true)`,
      [newUid, b.name, b.email, b.role, b.lotId ?? null, b.role === 'admin' ? (b.lotIds ?? null) : null],
    );
  } catch (e) {
    await deleteAuthUser(newUid).catch(() => {}); // do not leave a sign-in account with no profile behind
    throw e;
  }
  const created = await row('select * from users where uid = $1', [newUid]);
  res.status(201).json(userDto(created));
}));

r.patch('/users/:uid', requireAdmin, asyncH(async (req, res) => {
  const b = z.object({
    active: z.boolean().optional(), lotId: z.string().nullable().optional(), name: z.string().min(2).optional(),
    lotIds: z.array(z.string()).min(1).nullable().optional(),
    password: z.string().min(8).optional(), // reset password
  }).parse(req.body);
  const me = req.user!;
  const t = await row('select * from users where uid = $1', [req.params.uid]);
  if (!t) throw new HttpError(404, 'User not found');

  if (t.role === 'admin') {
    if (!isSuperAdmin(me)) throw new HttpError(403, 'Only a main administrator can change admins');
    if (req.params.uid === me.uid && (b.active === false || b.lotIds !== undefined)) throw new HttpError(400, 'You cannot change your own access');
  } else {
    if (!canAccessLot(me, t.lot_id)) throw new HttpError(403, 'You do not manage that parking lot');
    if (b.lotId !== undefined && !canAccessLot(me, b.lotId)) throw new HttpError(403, 'You do not manage that parking lot');
    if (b.lotIds !== undefined) throw new HttpError(400, 'lotIds applies to admins only');
  }
  const wanted = [...(b.lotId ? [b.lotId] : []), ...(b.lotIds ?? [])];
  if (wanted.length) {
    const found = await rows('select id from lots where id = any($1::text[])', [wanted]);
    if (found.length !== new Set(wanted).size) throw new HttpError(400, 'Parking lot not found');
  }

  const authUpdate: { disabled?: boolean; password?: string; name?: string } = {};
  if (b.active !== undefined) authUpdate.disabled = !b.active;
  if (b.password) authUpdate.password = b.password;
  if (b.name) authUpdate.name = b.name;
  if (Object.keys(authUpdate).length) await updateAuthUser(req.params.uid, authUpdate);

  const fields: Record<string, unknown> = {}; // keys are column names
  if (b.active !== undefined) fields.active = b.active;
  if (b.lotId !== undefined) fields.lot_id = b.lotId;
  if (b.name !== undefined) fields.name = b.name;
  if (b.lotIds !== undefined) fields.lot_ids = b.lotIds;
  await update('users', 'uid', req.params.uid, fields);
  forgetUser(req.params.uid); // a disabled or moved account takes effect straight away
  res.json({ ok: true });
}));

// Main admin only: remove an account completely
r.delete('/users/:uid', requireSuperAdmin, asyncH(async (req, res) => {
  if (req.params.uid === req.user!.uid) throw new HttpError(400, 'You cannot delete your own account');
  const u = await row('select * from users where uid = $1', [req.params.uid]);
  if (!u) throw new HttpError(404, 'User not found');
  await deleteAuthUser(req.params.uid);
  await pool.query('delete from users where uid = $1', [req.params.uid]);
  forgetUser(req.params.uid);
  await logAdmin(req.user!, `deleted the ${u.role} account of ${u.name}`);
  res.json({ ok: true });
}));

// ---- stats ----------------------------------------------------------------
r.get('/stats', requireAdmin, asyncH(async (req, res) => {
  const off = Number(process.env.TZ_OFFSET_HOURS ?? 3) * 3600_000;
  const DAY = 86400_000;
  const dayStart = Math.floor((Date.now() + off) / DAY) * DAY - off;
  const recentFrom = Date.now() - 14 * DAY; // enough history for the last 7 eighteen-hour days of every lot
  const lotId = (req.query.lotId as string | undefined) || undefined;
  const scope = lotScope(req.user!);
  if (lotId && !canAccessLot(req.user!, lotId)) throw new HttpError(403, 'You do not manage that parking lot');
  const inScope = (id: string) => !scope || scope.includes(id);
  const keep = (d: { lot_id: string }) => (!lotId || d.lot_id === lotId) && inScope(d.lot_id);
  // Demand = how many vehicles were recorded over a period (back-dated vehicles are counted on the date they entered)
  const demandDays = Math.min(365, Math.max(1, Math.round(Number(req.query.days ?? 30)) || 30));

  const out = await cached(`stats|${scope ? scope.join(',') : '*'}|${lotId ?? ''}|${demandDays}`, 60_000, async () => {
    const demandStart = dayStart - (demandDays - 1) * DAY;
    const [lotsAll, parkedAll, exitedAll, entriesAll, paymentsAll, demandAll] = await Promise.all([
      rows('select id, name, capacity, day_start from lots'),
      rows(`select lot_id, entry_at, day_start, size, rates, parking_type, monthly, paid_amount, billed_days from sessions where status = 'parked'`),
      rows(`select lot_id, entry_at, day_start, exit_at, amount, paid_amount, checked_out_by from sessions where exit_at >= $1`, [new Date(recentFrom)]),
      rows('select lot_id, plate_source, entry_at, day_start from sessions where entry_at >= $1', [new Date(recentFrom)]),
      rows('select * from payments where at >= $1', [new Date(recentFrom)]),
      rows('select lot_id, size, backdated, entry_at, day_start from sessions where entry_at >= $1', [new Date(demandStart)]),
    ]);
    const parked = parkedAll.filter(keep);
    const lotDocs = lotsAll.filter((l) => inScope(l.id));
    const exited = exitedAll.filter(keep);
    const entries = entriesAll.filter(keep);

    // Money = cash actually received (the `payments` records made at check-in or later). It counts in the 18-hour DAY the
    // vehicle was logged in (a day starts when a vehicle is logged in; see lib/days.ts), not on the day it was received.
    // Older records from before payment moved to check-in (no paid_amount) count in full in their vehicle's day.
    type Cash = { lotId: string; day: number; amount: number; uid: string; name: string };
    const cash: Cash[] = [];
    for (const x of paymentsAll.filter(keep)) {
      cash.push({ lotId: x.lot_id, day: ((x.day_start ?? x.entry_at ?? x.at) as Date).getTime(), amount: x.amount ?? 0, uid: x.by_user?.uid ?? 'unknown', name: x.by_user?.name ?? 'Unknown' });
    }
    for (const x of exited) {
      if (x.paid_amount === null && (x.amount ?? 0) > 0) {
        cash.push({ lotId: x.lot_id, day: ((x.day_start ?? x.entry_at) as Date).getTime(), amount: x.amount, uid: x.checked_out_by?.uid ?? 'unknown', name: x.checked_out_by?.name ?? 'Unknown' });
      }
    }

    // "Today" = the current 18-hour day of each lot: the latest day that was started, for as long as its 18 hours run
    // (when they end it resets; the next check-in starts a new day). Every "today" figure below (cash, check-ins, left, manual entries) uses it, in the same way as the app.
    const latest = new Map<string, number>();
    for (const l of lotDocs) if (l.day_start) latest.set(l.id, (l.day_start as Date).getTime());
    for (const c of cash) if (c.day > (latest.get(c.lotId) ?? 0)) latest.set(c.lotId, c.day);
    const lotsInView = lotDocs.filter((l) => !lotId || l.id === lotId);
    // A day counts as "today" while its 18 hours run and, after that, until none of its vehicles is left on the Parked
    // screen. Then every "today" figure of that lot goes back to zero; the next check-in starts a new day.
    const nowMs = Date.now();
    const active = new Map<string, number>();
    // After the 18 hours end, the session still counts as today for as long as one of its vehicles is still parked and
    // fully paid (it is still on the Parked screen); unpaid ones move to the Not paid list when the 18 hours end.
    const stillParked = (lot: string, day: number) => parkedAll.some((p) =>
      p.lot_id === lot && ((p.day_start ?? p.entry_at) as Date).getTime() === day &&
      sessionFee(p, nowMs).amount - (p.paid_amount ?? 0) <= 0);
    // The session before the latest one stays "today" while its paid vehicles are still on the Parked screen.
    const dayTimes = (lot: string) => [...entriesAll, ...parkedAll].filter((d) => d.lot_id === lot).map((d) => ((d.day_start ?? d.entry_at) as Date).getTime());
    for (const [k, v] of latest) {
      const before = dayTimes(k).filter((t) => t < v);
      const prev = before.length ? Math.max(...before) : undefined;
      if (prev !== undefined && stillParked(k, prev)) active.set(k, prev);
      else if (nowMs < v + 18 * 3600_000 || stillParked(k, v)) active.set(k, v);
    }

    // chart: one bar per 18-hour day (the latest 7 days of each lot; with several lots, bar N adds up every lot's Nth latest day)
    const daysByLot = new Map<string, number[]>();
    for (const l of lotsInView) {
      daysByLot.set(l.id, [...new Set(cash.filter((c) => c.lotId === l.id).map((c) => c.day))].sort((x, y) => y - x));
    }
    const fmtDay = (t: number) => { const iso = new Date(t + off).toISOString(); return `${iso.slice(5, 10)}\n${iso.slice(11, 16)}`; };
    const series = Array.from({ length: 7 }, (_, i) => {
      const idx = 6 - i; // 0 = the latest day
      let revenue = 0; let count = 0; let label = '';
      for (const l of lotsInView) {
        const d = (daysByLot.get(l.id) ?? [])[idx];
        if (d === undefined) continue;
        const items = cash.filter((c) => c.lotId === l.id && c.day === d);
        revenue += items.reduce((s, c) => s + c.amount, 0); count += items.length;
        if (!label) label = lotsInView.length === 1 ? fmtDay(d) : '';
      }
      if (!label) label = idx === 0 ? 'Latest day' : `${idx} days ago`;
      return { date: label, revenue, count };
    });

    // Demand: vehicles per day (or per week for long periods), split into cars and motorcycles
    const demand = demandAll.filter(keep);
    const bucketDays = demandDays <= 31 ? 1 : 7;
    const bucketCount = Math.ceil(demandDays / bucketDays);
    const demandSeries = Array.from({ length: bucketCount }, (_, i) => ({
      date: new Date(demandStart + i * bucketDays * DAY + off).toISOString().slice(0, 10), cars: 0, motorcycles: 0,
    }));
    for (const x of demand) {
      // a vehicle counts on the date of the 18-hour day it was logged in (back-dated ones on the day they first entered)
      const t = ((bucketDays === 1 ? (x.day_start ?? x.entry_at) : x.entry_at) as Date).getTime();
      const i = Math.min(bucketCount - 1, Math.max(0, Math.floor((t - demandStart) / (bucketDays * DAY))));
      if (x.size === 'motorcycle') demandSeries[i].motorcycles += 1; else demandSeries[i].cars += 1;
    }
    const demandCars = demand.filter((x) => x.size !== 'motorcycle').length;
    const demandOut = {
      days: demandDays,
      bucketDays,
      total: demand.length,
      cars: demandCars,
      motorcycles: demand.length - demandCars,
      backdated: demand.filter((x) => x.backdated === true).length,
      perDay: Math.round((demand.length / demandDays) * 10) / 10,
      series: demandSeries,
    };
    const dayOf = (lot: string) => active.get(lot);
    // Left today = vehicles of the current 18-hour session (the ones logged in during it) that have left, whenever they left
    const checkOutsToday = exited.filter((d) => dayOf(d.lot_id) !== undefined && ((d.day_start ?? d.entry_at) as Date).getTime() === dayOf(d.lot_id)).length;
    const todayEntries = entries.filter((d) => dayOf(d.lot_id) !== undefined && ((d.day_start ?? d.entry_at) as Date).getTime() === dayOf(d.lot_id));
    const current = cash.filter((c) => active.get(c.lotId) !== undefined && c.day === active.get(c.lotId));
    const revenueToday = current.reduce((s, c) => s + c.amount, 0);

    // Cash received per attendant for the current day (for reconciliation)
    const byMap = new Map<string, { name: string; cars: number; revenue: number }>();
    for (const c of current) {
      const row = byMap.get(c.uid) ?? { name: c.name, cars: 0, revenue: 0 };
      row.cars += 1; row.revenue += c.amount; byMap.set(c.uid, row);
    }
    const byAttendant = [...byMap.values()].sort((a, b) => b.revenue - a.revenue);

    return {
      parkedNow: parked.length,
      checkInsToday: todayEntries.length,
      checkOutsToday,
      manualEntriesToday: todayEntries.filter((d) => d.plate_source === 'manual').length,
      today: (() => {
        const single = lotsInView.length === 1;
        const t = single ? active.get(lotsInView[0].id) : undefined; // undefined once the 18 hours are over
        return { single, start: t ? new Date(t).toISOString() : null, end: t ? new Date(t + 18 * 3600_000).toISOString() : null };
      })(),
      byAttendant,
      revenueToday,
      revenue7d: series.reduce((s, d) => s + d.revenue, 0), // the last 7 eighteen-hour days
      series,
      demand: demandOut,
      occupancy: lotDocs.map((l) => ({
        lotId: l.id, name: l.name, capacity: l.capacity,
        parked: parkedAll.filter((d) => d.lot_id === l.id).length,
      })),
    };
  });
  res.json(out);
}));

// ---- cash by day ----------------------------------------------------------
// Cash for each 18-hour day (the day starts when its first vehicle is checked in). `from` / `to` are instants: the start of the
// first and of the last calendar day to look at, as worked out by the device that asks (so every phone and browser uses its own
// midnight). A day is listed under the date it STARTED, and its cash is the money for the vehicles logged in during it.
r.get('/cash-days', requireAdmin, asyncH(async (req, res) => {
  const DAY = 86400_000;
  const lotId = (req.query.lotId as string | undefined) || undefined;
  const scope = lotScope(req.user!);
  if (lotId && !canAccessLot(req.user!, lotId)) throw new HttpError(403, 'You do not manage that parking lot');
  const fromMs = Date.parse(String(req.query.from ?? ''));
  const toMs = Date.parse(String(req.query.to ?? ''));
  if (Number.isNaN(fromMs) || Number.isNaN(toMs) || toMs < fromMs) throw new HttpError(400, 'Choose a valid date');
  const endMs = toMs + DAY; // the whole last day
  if (endMs - fromMs > 400 * DAY) throw new HttpError(400, 'Choose a period of up to 400 days');
  const lotsFilter = lotId ? [lotId] : scope; // null = every lot (super admin)
  const lotSql = lotsFilter ? ' and lot_id = any($3)' : '';
  const args = (extra: unknown[] = []) => [new Date(fromMs), new Date(endMs), ...(lotsFilter ? [lotsFilter] : []), ...extra];

  const [lotsAll, sess, pays] = await Promise.all([
    rows('select id, name from lots'),
    rows(`select lot_id, plate_source, backdated, entry_at, day_start, exit_at, amount, paid_amount, checked_out_by from sessions
          where coalesce(day_start, entry_at) >= $1 and coalesce(day_start, entry_at) < $2${lotSql}`, args()),
    rows(`select lot_id, amount, by_user, coalesce(day_start, entry_at, at) as day from payments
          where coalesce(day_start, entry_at, at) >= $1 and coalesce(day_start, entry_at, at) < $2${lotSql}`, args()),
  ]);
  const lotName = new Map<string, string>(lotsAll.map((l: any) => [l.id, l.name]));

  type Day = { lotId: string; lotName: string; start: number; cash: number; payments: number; checkIns: number; left: number; manual: number; backdated: number; by: Map<string, { name: string; cars: number; revenue: number }> };
  const days = new Map<string, Day>();
  const dayOf = (lot: string, t: number): Day => {
    const key = `${lot}|${t}`;
    let d = days.get(key);
    if (!d) { d = { lotId: lot, lotName: lotName.get(lot) ?? '', start: t, cash: 0, payments: 0, checkIns: 0, left: 0, manual: 0, backdated: 0, by: new Map() }; days.set(key, d); }
    return d;
  };
  const addCash = (d: Day, amount: number, uid: string, name: string) => {
    d.cash += amount; d.payments += 1;
    const b = d.by.get(uid) ?? { name, cars: 0, revenue: 0 };
    b.cars += 1; b.revenue += amount; d.by.set(uid, b);
  };
  for (const x of pays) addCash(dayOf(x.lot_id, (x.day as Date).getTime()), x.amount ?? 0, x.by_user?.uid ?? 'unknown', x.by_user?.name ?? 'Unknown');
  for (const x of sess) {
    const d = dayOf(x.lot_id, ((x.day_start ?? x.entry_at) as Date).getTime());
    if (x.backdated === true) { d.backdated += 1; continue; } // vehicles back-dated for demand figures are not part of a day's work
    d.checkIns += 1;
    if (x.plate_source === 'manual') d.manual += 1;
    if (x.exit_at) d.left += 1;
    // records from before payment moved to check-in (no paid_amount) count in full
    if (x.paid_amount === null && x.exit_at && (x.amount ?? 0) > 0) addCash(d, x.amount, x.checked_out_by?.uid ?? 'unknown', x.checked_out_by?.name ?? 'Unknown');
  }
  const list = [...days.values()]
    .filter((d) => d.checkIns > 0 || d.cash > 0)
    .sort((a, b) => b.start - a.start || a.lotName.localeCompare(b.lotName))
    .map((d) => ({
      lotId: d.lotId, lotName: d.lotName,
      start: new Date(d.start).toISOString(), end: new Date(d.start + 18 * 3600_000).toISOString(),
      cash: d.cash, payments: d.payments, checkIns: d.checkIns, left: d.left, manualEntries: d.manual, backdated: d.backdated,
      byAttendant: [...d.by.values()].sort((a, b) => b.revenue - a.revenue),
    }));
  res.json({ total: list.reduce((t, d) => t + d.cash, 0), days: list });
}));

// ---- activity feed --------------------------------------------------------
r.get('/activity', requireAdmin, asyncH(async (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 50), 200);
  const scope = lotScope(req.user!);
  const lotId = (req.query.lotId as string | undefined) || undefined;
  if (lotId && !canAccessLot(req.user!, lotId)) throw new HttpError(403, 'You do not manage that parking lot');
  // The super admin sees every lot's events (or one lot when a lot is chosen). A lot admin only ever sees their own lots.
  const where: string[] = []; const p: unknown[] = [];
  if (lotId) { p.push(lotId); where.push(`lot_id = $${p.length}`); }
  else if (scope) { p.push(scope); where.push(`lot_id = any($${p.length}::text[])`); }
  // A lot admin never sees what the super admin does (their sign-ins, edits and deletions).
  if (scope) where.push(`(user_id is null or user_id not in (select uid from users where role = 'admin' and lot_ids is null and lot_id is null))`);
  p.push(limit);
  const list = await rows(`select * from activity ${where.length ? 'where ' + where.join(' and ') : ''} order by at desc limit $${p.length}`, p);
  res.json(list.map(activityDto));
}));

// Super admin only: delete activity lines (one, or every line of the chosen lot / all lots)
// Deleting a PAYMENT line also takes that payment out of the vehicle and out of every cash figure and total.
r.delete('/activity/:id', requireSuperAdmin, asyncH(async (req, res) => {
  await tx(async (c) => {
    const a = await row('select * from activity where id = $1', [req.params.id], c);
    if (!a) return;
    if (a.type === 'PAYMENT' && a.session_id && a.amount != null) {
      const pay = await row('select id from payments where session_id = $1 and amount = $2 and at = $3 limit 1', [a.session_id, a.amount, a.at], c);
      if (pay) {
        await c.query('delete from payments where id = $1', [pay.id]);
        const s = await row('select * from sessions where id = $1 for update', [a.session_id], c);
        if (s) {
          let removed = false;
          const kept = ((s.payments ?? []) as any[]).filter((x) => {
            if (!removed && x.amount === a.amount && new Date(x.at).getTime() === (a.at as Date).getTime()) { removed = true; return false; }
            return true;
          });
          const paid = Math.max(0, (s.paid_amount ?? 0) - a.amount);
          const f: Record<string, unknown> = { paid_amount: paid, payments: json(kept) };
          if (s.status === 'exited') f.unpaid = (s.amount ?? 0) - paid > 0;
          await update('sessions', 'id', s.id, f, c);
        }
      }
    }
    await c.query('delete from activity where id = $1', [req.params.id]);
  });
  clearCache();
  res.json({ ok: true });
}));
r.delete('/activity', requireSuperAdmin, asyncH(async (req, res) => {
  const lotId = (req.query.lotId as string | undefined) || undefined;
  if (lotId) await pool.query('delete from activity where lot_id = $1', [lotId]);
  else await pool.query('delete from activity');
  res.json({ ok: true });
}));

export default r;
