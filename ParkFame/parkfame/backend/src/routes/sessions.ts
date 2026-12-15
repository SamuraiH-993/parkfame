import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { isUniqueViolation, json, pool, row, rows, tx, update } from '../db';
import { applyFixedRates, billedUntilMs, FIXED_RATES, sessionFee, stayFee } from '../billing';
import { RateConfig, VEHICLE_SIZES, PARKING_TYPES, AppUser, ParkingType, VehicleSize } from '../types';
import { cached, clearCache } from '../lib/cache';
import { paymentDayStart, resolveDayStart } from '../lib/days';
import { addActivity, asyncH, HttpError, isMonthlyPlate, logAdmin, normalizePlate, serialize, sessionDto } from '../lib/util';
import { canAccessLot, lotScope, requireAdmin, requireSuperAdmin } from '../middleware';

const r = Router();

const checkInSchema = z.object({
  plate: z.string().min(1).max(60), // any plate: no fixed number of letters/digits
  size: z.enum(VEHICLE_SIZES as [VehicleSize, ...VehicleSize[]]),
  lotId: z.string().optional(),
  ownerName: z.string().max(80).optional(),
  ownerPhone: z.string().max(20).optional(),
  photoBase64: z.string().max(900_000).optional(),
  plateSource: z.enum(['scan', 'manual']).default('manual'),
  detectedPlate: z.string().max(24).optional(),
  entryAt: z.string().datetime().optional(), // back-dating: car was already parked before it was logged (admin accounts only)
  parkingType: z.enum(PARKING_TYPES as [ParkingType, ...ParkingType[]]).default('standard'), // 'day' = flat day-parking fee
  clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(), // makes retries / offline sync safe (no duplicates)
  capturedAt: z.string().datetime().optional(), // when the phone captured it (offline sync)
  paid: z.boolean().default(false), // did the customer pay when checking in?
  paidAmount: z.number().int().min(0).max(5_000_000).optional(), // cash received at check-in; more than one day = paying days upfront
});

const MAX_OFFLINE_DAYS = 14;
const MAX_BACKDATE_DAYS = 400;
const MAX_UPFRONT_DAYS = 31;

/** Fee for the whole stay up to `endMs` (monthly cars: UGX 2,000 per night). `s` is a `sessions` row. */
const feeOf = (s: any, endMs: number) =>
  // a vehicle that already left keeps the final fee that was worked out at check-out
  s.status === 'exited' && s.amount != null
    ? { minutes: s.minutes ?? 0, blocks: s.blocks ?? 0, amount: s.amount as number }
    : sessionFee(s, endMs); // days billed by hand (see /bill-again); monthly and day parking use the time-based fee

/** Cash received so far. Records from before payment moved to check-in: a finished stay counts as paid. */
const paidOf = (s: any): number => s.paid_amount ?? (s.status === 'exited' ? (s.amount ?? 0) : 0);

function assertAccess(u: AppUser, lotId: string) {
  if (!canAccessLot(u, lotId)) throw new HttpError(403, 'This car belongs to another parking lot');
}

// ---- list -----------------------------------------------------------------
/** The list of vehicles that already left only goes back this many days (older ones are found with the search). */
const LEFT_DAYS = 2;
/** Lists are remembered until something is written (see clearCache); this is only a safety net. */
const LIST_TTL_MS = 30 * 60_000;

r.get('/', asyncH(async (req, res) => {
  const u = req.user!;
  const lotId = u.role === 'attendant' ? u.lotId : (req.query.lotId as string | undefined);
  const scope = lotScope(u);
  if (lotId && !canAccessLot(u, lotId)) throw new HttpError(403, 'You do not manage that parking lot');
  const status = req.query.status as string | undefined;
  const search = normalizePlate(String(req.query.q ?? ''));

  const key = `list|${scope ? scope.join(',') : '*'}|${lotId ?? ''}|${status ?? ''}|${search}`;
  const items = await cached(key, LIST_TTL_MS, async () => {
    const where: string[] = []; const p: unknown[] = [];
    const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replace('?', `$${p.length}`)); };

    if (status === 'exited' && !search) {
      // only the latest days; older vehicles are found with the search
      // ...plus older vehicles that paid a debt in these days (their money counts in today's cash)
      p.push(new Date(Date.now() - LEFT_DAYS * 86400_000));
      where.push(`status = 'exited' and (exit_at >= $${p.length} or id in (select session_id from payments where at >= $${p.length}))`);
    } else {
      if (status === 'parked' || status === 'exited') add('status = ?', status);
      // every vehicle that has left with money still owing (this is what the Not Paid screen needs)
      else if (status === 'unpaid') { where.push(`status = 'exited'`); where.push('unpaid = true'); }
    }
    if (lotId) add('lot_id = ?', lotId);
    if (scope) add('lot_id = any(?::text[])', scope);
    if (search) add(`plate like '%' || ? || '%'`, search); // plates are stored as A-Z0-9 only, so no wildcard characters can appear

    const list = await rows(
      `select * from sessions ${where.length ? 'where ' + where.join(' and ') : ''}
       order by coalesce(exit_at, entry_at) desc limit 300`, p);
    return list.map((s) => sessionDto(s, true)); // every check-in requires a photo
  });
  res.json(items);
}));

// ---- check-in -------------------------------------------------------------
r.post('/check-in', asyncH(async (req, res) => {
  const body = checkInSchema.parse(req.body);
  const u = req.user!;
  // Back-dating is reserved for admin accounts. The role comes from the database, never from the client.
  if (body.entryAt !== undefined && u.role !== 'admin') throw new HttpError(403, 'Only an admin can back-date a check-in');
  const lotId = u.role === 'attendant' ? u.lotId : (body.lotId ?? u.lotId);
  if (!lotId) throw new HttpError(400, 'No parking lot is assigned to this account');
  assertAccess(u, lotId);
  const sid = body.clientId ? `c_${body.clientId}` : null;
  if (sid) {
    const dup = await row('select * from sessions where id = $1', [sid]);
    if (dup) { assertAccess(u, dup.lot_id); return res.status(200).json(sessionDto(dup, true)); } // already received
  }
  const lot = await row('select * from lots where id = $1', [lotId]);
  if (!lot) throw new HttpError(404, 'Parking lot not found');

  const plate = normalizePlate(body.plate);
  if (plate.length < 1 || plate.length > 30) throw new HttpError(400, 'Number plate must be 1 to 30 letters/digits');
  const detected = body.detectedPlate ? normalizePlate(body.detectedPlate) : null;
  if (!body.photoBase64) throw new HttpError(400, 'A photo of the number plate is required');
  // Anti-fraud: a scanned plate can never be altered. Only an explicit "manual" entry may differ, and it is flagged.
  if (body.plateSource === 'scan' && plate !== detected) throw new HttpError(400, 'A scanned plate cannot be edited. Retake the photo or use manual entry.');
  const manual = body.plateSource === 'manual';
  const parked = await rows(`select plate from sessions where lot_id = $1 and status = 'parked'`, [lotId]);
  if (parked.some((d) => d.plate === plate)) throw new HttpError(409, `${plate} is already parked in this lot`);

  const id = sid ?? randomUUID();
  const nowMs = Date.now();
  // capturedAt = when the phone really took the photo (differs from "now" only for offline sync)
  let capturedMs = nowMs;
  if (body.capturedAt) {
    capturedMs = new Date(body.capturedAt).getTime();
    if (capturedMs > nowMs + 5 * 60_000) throw new HttpError(400, 'Capture time cannot be in the future');
    if (capturedMs < nowMs - MAX_OFFLINE_DAYS * 86400_000) throw new HttpError(400, `Offline records older than ${MAX_OFFLINE_DAYS} days cannot be synced`);
  }
  const syncedLate = capturedMs < nowMs - 2 * 60_000;
  const captured = new Date(Math.min(capturedMs, nowMs));
  let entryAt = captured;
  let backdated = false;
  if (body.entryAt) {
    const t = new Date(body.entryAt).getTime();
    if (t > capturedMs + 5 * 60_000) throw new HttpError(400, 'Entry time cannot be in the future');
    if (t < capturedMs - MAX_BACKDATE_DAYS * 86400_000) throw new HttpError(400, `Entry time cannot be more than ${MAX_BACKDATE_DAYS} days ago`);
    if (t < capturedMs - 60_000) { entryAt = new Date(t); backdated = true; }
  }
  // a car that is physically there must always be recordable, so a late (offline) sync ignores the capacity limit
  if (!syncedLate && parked.length >= lot.capacity) throw new HttpError(409, 'Parking lot is full');
  const monthly = await isMonthlyPlate(lotId, plate, nowMs); // a registered monthly payer is tagged automatically
  // Payment is taken at check-in: "paid" means the first block (or first night / flat day fee) was received.
  const firstFee = stayFee(entryAt.getTime(), entryAt.getTime() + 60_000, body.size, lot.rates as RateConfig, body.parkingType, monthly).amount;
  // Paying days upfront (e.g. UGX 3,000 for a motorcycle = 3 days): the amount received is recorded in full on this day,
  // and that many days are billed, so the vehicle owes nothing until they are over. Not for monthly cars, day parking or
  // back-dated vehicles. Any amount left over after whole days stays as credit toward the next day.
  let received = body.paid ? firstFee : 0;
  let upfrontDays = 1;
  if (body.paid && firstFee > 0 && body.paidAmount != null && !monthly && body.parkingType !== 'day' && !backdated) {
    if (body.paidAmount < firstFee) throw new HttpError(400, `The amount must be at least one day (UGX ${firstFee.toLocaleString('en-US')})`);
    upfrontDays = Math.floor(body.paidAmount / firstFee);
    if (upfrontDays > MAX_UPFRONT_DAYS) throw new HttpError(400, `At most ${MAX_UPFRONT_DAYS} days can be paid upfront`);
    received = body.paidAmount;
  }
  const paidNow = received;
  // days billed so far: the days paid upfront (a vehicle recorded as already parked earlier owes the days since it entered)
  const billedDays = monthly || body.parkingType === 'day' ? null
    : (backdated ? Math.max(1, stayFee(entryAt.getTime(), nowMs, body.size, lot.rates as RateConfig, 'standard', false).blocks) : upfrontDays);
  const by = { uid: u.uid, name: u.name };
  const payments = received > 0 ? [{ amount: received, at: captured.toISOString(), by, ...(upfrontDays > 1 ? { upfrontDays } : {}) }] : [];
  // the 18-hour day this vehicle belongs to (starts a new day when the previous one has ended)
  const dayStart = await resolveDayStart(lotId, entryAt.getTime());

  const sizeLabel = lot.rates?.sizes?.[body.size]?.label ?? body.size;
  const message = `${u.name} checked in ${plate} (${sizeLabel})${body.parkingType === 'day' ? ' [DAY PARKING]' : ''}${monthly ? ' [MONTHLY]' : ''}${body.paid ? ` [PAID UGX ${received.toLocaleString('en-US')}${upfrontDays > 1 ? ` UPFRONT: ${upfrontDays} DAYS` : ''}]` : ' [NOT PAID]'}${manual ? ' [MANUAL ENTRY - scan not used]' : ''}${backdated ? ` [BACK-DATED: parked since ${entryAt.toISOString()}]` : ''}${syncedLate ? ` [RECORDED OFFLINE at ${captured.toISOString()}, synced later]` : ''}`;

  try {
    // everything below is saved together or not at all
    await tx(async (c) => {
      await c.query(
        `insert into sessions (id, lot_id, lot_name, plate, size, parking_type, status, monthly, paid_amount, payments, day_start,
           plate_source, detected_plate, owner_name, owner_phone, entry_at, backdated, synced_late, recorded_at, rates, checked_in_by, billed_days)
         values ($1,$2,$3,$4,$5,$6,'parked',$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb,$20::jsonb,$21)`,
        [id, lotId, lot.name, plate, body.size, body.parkingType, monthly, paidNow, json(payments), dayStart,
          body.plateSource, detected, body.ownerName ?? null, body.ownerPhone ?? null, entryAt, backdated, syncedLate, new Date(nowMs),
          json(applyFixedRates(lot.rates)), json(by), billedDays],
      );
      await c.query('insert into session_photos (session_id, photo) values ($1,$2)', [id, body.photoBase64]);
      await addActivity({
        type: 'CHECK_IN', message, flagged: manual || backdated, sessionId: id, plate,
        userId: u.uid, userName: u.name, lotId, lotName: lot.name, at: captured,
      }, c);
      if (received > 0) {
        await c.query(
          `insert into payments (id, session_id, plate, lot_id, lot_name, amount, kind, at, entry_at, day_start, by_user)
           values ($1,$2,$3,$4,$5,$6,'check-in',$7,$8,$9,$10::jsonb)`,
          [randomUUID(), id, plate, lotId, lot.name, received, captured, entryAt, dayStart, json(by)],
        );
      }
    });
    clearCache();
  } catch (e) {
    if (sid && isUniqueViolation(e)) { // two retries raced: keep the first
      const first = await row('select * from sessions where id = $1', [id]);
      if (first) return res.status(200).json(sessionDto(first, true));
    }
    throw e;
  }
  res.status(201).json(sessionDto((await row('select * from sessions where id = $1', [id]))!, true));
}));

// ---- back-dating: an admin records a vehicle that was already parked before the app was in use -------------------
// Lot admins can only do this for their own lots. No photo is needed (the vehicle may have been there for a long time).
r.post('/backdate', requireAdmin, asyncH(async (req, res) => {
  const b = z.object({
    lotId: z.string().min(1),
    plate: z.string().min(1).max(60),
    size: z.enum(VEHICLE_SIZES as [VehicleSize, ...VehicleSize[]]),
    entryAt: z.string().datetime(),
    ownerName: z.string().max(80).optional(),
    ownerPhone: z.string().max(20).optional(),
    settled: z.boolean().default(true), // true = the time before today is already paid, so nothing is owing for it
  }).parse(req.body);
  const u = req.user!;
  assertAccess(u, b.lotId);
  const lot = await row('select * from lots where id = $1', [b.lotId]);
  if (!lot) throw new HttpError(404, 'Parking lot not found');
  const plate = normalizePlate(b.plate);
  if (plate.length < 1 || plate.length > 30) throw new HttpError(400, 'Number plate must be 1 to 30 letters/digits');
  const nowMs = Date.now();
  const t = new Date(b.entryAt).getTime();
  if (t > nowMs) throw new HttpError(400, 'Entry time cannot be in the future');
  if (t < nowMs - MAX_BACKDATE_DAYS * 86400_000) throw new HttpError(400, `Entry time cannot be more than ${MAX_BACKDATE_DAYS} days ago`);
  const parked = await rows(`select plate from sessions where lot_id = $1 and status = 'parked'`, [b.lotId]);
  if (parked.some((d) => d.plate === plate)) throw new HttpError(409, `${plate} is already parked in this lot`);

  const entryAt = new Date(t);
  const monthly = await isMonthlyPlate(b.lotId, plate, nowMs);
  const owedSoFar = stayFee(t, nowMs, b.size, lot.rates as RateConfig, 'standard', monthly).amount;
  const paidNow = b.settled ? owedSoFar : 0;
  const backBilledDays = monthly ? null : Math.max(1, stayFee(t, nowMs, b.size, lot.rates as RateConfig, 'standard', false).blocks);
  const by = { uid: u.uid, name: u.name };
  // recorded as "paid before the app" only on the vehicle itself: it is NOT added to the cash totals
  const payments = b.settled ? [{ amount: owedSoFar, at: new Date(nowMs).toISOString(), by, note: 'before-app' }] : [];
  const dayStart = await resolveDayStart(b.lotId, t);
  const id = randomUUID();
  const sizeLabel = lot.rates?.sizes?.[b.size]?.label ?? b.size;
  const message = `${u.name} back-dated ${plate} (${sizeLabel}) [BACK-DATED: parked since ${entryAt.toISOString()}]${b.settled ? ' [PAID UP TO TODAY]' : ' [NOT PAID]'}`;

  await tx(async (c) => {
    await c.query(
      `insert into sessions (id, lot_id, lot_name, plate, size, parking_type, status, monthly, paid_amount, payments, day_start,
         plate_source, detected_plate, owner_name, owner_phone, entry_at, backdated, synced_late, recorded_at, rates, checked_in_by, billed_days)
       values ($1,$2,$3,$4,$5,'standard','parked',$6,$7,$8::jsonb,$9,'manual',null,$10,$11,$12,true,false,$13,$14::jsonb,$15::jsonb,$16)`,
      [id, b.lotId, lot.name, plate, b.size, monthly, paidNow, json(payments), dayStart,
        b.ownerName || null, b.ownerPhone || null, entryAt, new Date(nowMs), json(applyFixedRates(lot.rates)), json(by), backBilledDays],
    );
    await addActivity({
      type: 'CHECK_IN', message, flagged: true, sessionId: id, plate,
      userId: u.uid, userName: u.name, lotId: b.lotId, lotName: lot.name, at: new Date(nowMs),
    }, c);
  });
  clearCache();
  res.status(201).json(sessionDto((await row('select * from sessions where id = $1', [id]))!, false));
}));

// ---- main admin: edit / delete any vehicle record -------------------------
r.patch('/:id', requireSuperAdmin, asyncH(async (req, res) => {
  const b = z.object({
    plate: z.string().min(1).max(60).optional(),
    size: z.enum(VEHICLE_SIZES as [VehicleSize, ...VehicleSize[]]).optional(),
    entryAt: z.string().datetime().optional(),
    ownerName: z.string().max(80).nullable().optional(),
    ownerPhone: z.string().max(20).nullable().optional(),
  }).parse(req.body);
  const id = req.params.id;
  const s = await row('select * from sessions where id = $1', [id]);
  if (!s) throw new HttpError(404, 'Not found');
  const upd: Record<string, unknown> = {}; // keys are column names

  if (b.plate !== undefined) {
    const plate = normalizePlate(b.plate);
    if (plate.length < 1 || plate.length > 30) throw new HttpError(400, 'Number plate must be 1 to 30 letters/digits');
    if (plate !== s.plate && s.status === 'parked') {
      const dup = await rows(`select id, plate from sessions where lot_id = $1 and status = 'parked'`, [s.lot_id]);
      if (dup.some((d) => d.id !== id && d.plate === plate)) throw new HttpError(409, `${plate} is already parked in this lot`);
    }
    upd.plate = plate;
  }
  if (b.size !== undefined) upd.size = b.size;
  if (b.ownerName !== undefined) upd.owner_name = b.ownerName;
  if (b.ownerPhone !== undefined) upd.owner_phone = b.ownerPhone;
  if (b.entryAt !== undefined) {
    const t = new Date(b.entryAt).getTime();
    if (t > Date.now() + 5 * 60_000) throw new HttpError(400, 'Entry time cannot be in the future');
    if (s.exit_at && t > (s.exit_at as Date).getTime()) throw new HttpError(400, 'Entry time cannot be after the check-out time');
    upd.entry_at = new Date(t);
  }
  if (!Object.keys(upd).length) return res.json({ ok: true });

  // a finished session keeps its amount in sync with the corrected details
  if (s.status === 'exited' && (upd.size !== undefined || upd.entry_at !== undefined)) {
    const entry = (upd.entry_at as Date | undefined) ?? (s.entry_at as Date);
    const q = sessionFee({ ...s, entry_at: entry, size: (upd.size as VehicleSize | undefined) ?? s.size }, (s.exit_at as Date).getTime());
    upd.amount = q.amount; upd.minutes = q.minutes; upd.blocks = q.blocks;
    upd.unpaid = q.amount - paidOf(s) > 0;
  }
  await update('sessions', 'id', id, upd);
  clearCache();
  const newPlate = upd.plate as string | undefined;
  await logAdmin(req.user!, `edited the record of ${s.plate}${newPlate && newPlate !== s.plate ? ` (now ${newPlate})` : ''}`, { plate: newPlate ?? s.plate, sessionId: id, lotId: s.lot_id, lotName: s.lot_name });
  res.json({ ok: true });
}));

r.delete('/:id', requireSuperAdmin, asyncH(async (req, res) => {
  const s = await row('select * from sessions where id = $1', [req.params.id]);
  if (!s) throw new HttpError(404, 'Not found');
  await pool.query('delete from payments where session_id = $1', [req.params.id]); // its cash leaves the totals too
  await pool.query('delete from sessions where id = $1', [req.params.id]); // the photo row is removed with it
  clearCache();
  await logAdmin(req.user!, `deleted the record of ${s.plate}`, { plate: s.plate, lotId: s.lot_id, lotName: s.lot_name });
  res.json({ ok: true });
}));

// ---- detail (with photo) --------------------------------------------------
r.get('/:id', asyncH(async (req, res) => {
  const s = await row(
    'select s.*, p.photo from sessions s left join session_photos p on p.session_id = s.id where s.id = $1', [req.params.id]);
  if (!s) throw new HttpError(404, 'Not found');
  assertAccess(req.user!, s.lot_id);
  res.json({ ...sessionDto(s), photo: s.photo ?? null });
}));

// ---- live fee quote -------------------------------------------------------
r.get('/:id/quote', asyncH(async (req, res) => {
  const s = await row('select * from sessions where id = $1', [req.params.id]);
  if (!s) throw new HttpError(404, 'Not found');
  assertAccess(req.user!, s.lot_id);
  const q = feeOf(s, s.status === 'exited' && s.exit_at ? (s.exit_at as Date).getTime() : Date.now());
  const paid = paidOf(s);
  res.json({ ...q, paidAmount: paid, balance: Math.max(0, q.amount - paid) });
}));

// ---- check-out: the vehicle has left. It is NOT linked to payment; any money still owing stays on the Not Paid list ----
r.post('/:id/check-out', asyncH(async (req, res) => {
  const u = req.user!;
  // exitAt = when the vehicle really left (only differs from "now" when the phone was offline)
  const body = z.object({ exitAt: z.string().datetime().optional() }).parse(req.body ?? {});

  const out = await tx(async (c) => {
    const s = await row('select * from sessions where id = $1 for update', [req.params.id], c); // lock: two phones cannot check out the same car
    if (!s) throw new HttpError(404, 'Not found');
    assertAccess(u, s.lot_id);
    if (s.status !== 'parked') throw new HttpError(409, 'This car has already been checked out');
    const nowMs = Date.now();
    let exitMs = nowMs;
    let late = false;
    if (body.exitAt) {
      const t = new Date(body.exitAt).getTime();
      if (t > nowMs + 5 * 60_000) throw new HttpError(400, 'Check-out time cannot be in the future');
      if (t < nowMs - MAX_OFFLINE_DAYS * 86400_000) throw new HttpError(400, `Offline records older than ${MAX_OFFLINE_DAYS} days cannot be synced`);
      if (t < (s.entry_at as Date).getTime()) throw new HttpError(400, 'Check-out time cannot be before the check-in time');
      exitMs = Math.min(t, nowMs);
      late = t < nowMs - 2 * 60_000;
    }
    const exitAt = new Date(exitMs);
    const q = feeOf(s, exitMs);
    const paid = paidOf(s);
    const balance = Math.max(0, q.amount - paid);
    await update('sessions', 'id', s.id, {
      status: 'exited', exit_at: exitAt, amount: q.amount, minutes: q.minutes, blocks: q.blocks,
      paid_amount: paid, unpaid: balance > 0, checked_out_by: json({ uid: u.uid, name: u.name }),
      ...(late ? { synced_late: true } : {}),
    }, c);
    await addActivity({
      type: 'CHECK_OUT',
      message: `${u.name} checked out ${s.plate} (left the parking)${balance > 0 ? ` [NOT PAID: UGX ${balance.toLocaleString('en-US')} still owing]` : ''}${late ? ` [RECORDED OFFLINE at ${exitAt.toISOString()}, synced later]` : ''}`,
      sessionId: s.id, plate: s.plate, userId: u.uid, userName: u.name, lotId: s.lot_id, lotName: s.lot_name, at: exitAt,
    }, c);
    return { ...q, paidAmount: paid, balance };
  });
  clearCache();
  res.json(serialize(out));
}));

// ---- pay: records cash received for a vehicle (parked or already gone). Settles everything owed up to that moment ----
r.post('/:id/pay', asyncH(async (req, res) => {
  const u = req.user!;
  // `at` = when the phone really received the cash (only differs from "now" when the phone was offline)
  // `amount` = how much was received (optional: leave it out for the full balance). Paying part of it is allowed;
  // the rest stays owing. `clientId` makes a retry safe (the same payment is never recorded twice).
  const body = z.object({
    at: z.string().datetime().optional(),
    amount: z.number().positive().max(1_000_000_000).optional(),
    clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  }).parse(req.body ?? {});
  const payId = body.clientId ? `p_${body.clientId}` : randomUUID();

  const out = await tx(async (c) => {
    const s = await row('select * from sessions where id = $1 for update', [req.params.id], c);
    if (!s) throw new HttpError(404, 'Not found');
    assertAccess(u, s.lot_id);
    const dup = body.clientId ? await row('select amount from payments where id = $1', [payId], c) : null;
    if (dup) {
      // this exact payment was already recorded (a retry): report it again instead of recording it twice
      const paidNow = paidOf(s);
      const total = feeOf(s, s.status === 'exited' && s.exit_at ? (s.exit_at as Date).getTime() : Date.now()).amount;
      return { amount: dup.amount as number, paidAmount: paidNow, balance: Math.max(0, total - paidNow) };
    }
    const nowMs = Date.now();
    let atMs = nowMs;
    let late = false;
    if (body.at) {
      const t = new Date(body.at).getTime();
      if (t > nowMs + 5 * 60_000) throw new HttpError(400, 'Payment time cannot be in the future');
      if (t < nowMs - MAX_OFFLINE_DAYS * 86400_000) throw new HttpError(400, `Offline records older than ${MAX_OFFLINE_DAYS} days cannot be synced`);
      if (t < (s.entry_at as Date).getTime()) throw new HttpError(400, 'Payment time cannot be before the check-in time');
      atMs = Math.min(t, nowMs);
      late = t < nowMs - 2 * 60_000;
    }
    const at = new Date(atMs);
    const q = feeOf(s, s.status === 'exited' && s.exit_at ? (s.exit_at as Date).getTime() : atMs);
    const paid = paidOf(s);
    const owed = Math.max(0, q.amount - paid);
    if (owed <= 0) throw new HttpError(409, 'This vehicle has already been paid in full');
    const received = body.amount !== undefined ? Math.min(Math.round(body.amount), owed) : owed; // never more than what is owed
    if (received <= 0) throw new HttpError(400, 'Enter an amount greater than zero');
    const remaining = owed - received;
    const by = { uid: u.uid, name: u.name };
    // cash received after the vehicle's session is over (a debt being paid) counts in the session that is "today" now
    const payDay = await paymentDayStart(s.lot_id, s.id, ((s.day_start ?? s.entry_at) as Date).getTime(), atMs, s.status === 'parked' && remaining <= 0, c);
    const entry = { amount: received, at: at.toISOString(), by, dayStart: payDay.toISOString() };
    await update('sessions', 'id', s.id, {
      paid_amount: paid + received, payments: json([...(s.payments ?? []), entry]), unpaid: remaining > 0,
    }, c);
    await c.query(
      `insert into payments (id, session_id, plate, lot_id, lot_name, amount, kind, at, entry_at, day_start, by_user)
       values ($1,$2,$3,$4,$5,$6,'later',$7,$8,$9,$10::jsonb)`,
      [payId, s.id, s.plate, s.lot_id, s.lot_name, received, at, s.entry_at, payDay, json(by)],
    );
    await addActivity({
      type: 'PAYMENT',
      message: `${u.name} received UGX ${received.toLocaleString('en-US')} cash from ${s.plate}${remaining > 0 ? ` [PART PAYMENT: UGX ${remaining.toLocaleString('en-US')} still owing]` : ''}${late ? ` [RECORDED OFFLINE at ${at.toISOString()}, synced later]` : ''}`,
      sessionId: s.id, plate: s.plate, amount: received, userId: u.uid, userName: u.name, lotId: s.lot_id, lotName: s.lot_name, at,
    }, c);
    return { amount: received, paidAmount: paid + received, balance: remaining };
  });
  clearCache();
  res.json(out);
}));

// ---- bill another day: nothing is billed automatically; staff add the next day once the billed day has ended ----
r.post('/:id/bill-again', asyncH(async (req, res) => {
  const u = req.user!;
  const out = await tx(async (c) => {
    const s = await row('select * from sessions where id = $1 for update', [req.params.id], c);
    if (!s) throw new HttpError(404, 'Not found');
    assertAccess(u, s.lot_id);
    if (s.status !== 'parked') throw new HttpError(409, 'This vehicle has already left');
    const until = billedUntilMs(s);
    if (until === null) throw new HttpError(409, 'This vehicle is not billed day by day');
    if (Date.now() < until) throw new HttpError(409, 'The billed day has not ended yet');
    const days = Number(s.billed_days) + 1;
    await update('sessions', 'id', s.id, { billed_days: days }, c);
    const rate = FIXED_RATES[s.size as VehicleSize] ?? FIXED_RATES.small;
    await addActivity({
      type: 'ADMIN', message: `${u.name} billed ${s.plate} for another day (day ${days}, UGX ${rate.toLocaleString('en-US')})`,
      sessionId: s.id, plate: s.plate, amount: rate, userId: u.uid, userName: u.name, lotId: s.lot_id, lotName: s.lot_name, at: new Date(),
    }, c);
    const fresh = await row('select * from sessions where id = $1', [s.id], c);
    return sessionDto(fresh!, true);
  });
  clearCache();
  res.json(out);
}));

export default r;
