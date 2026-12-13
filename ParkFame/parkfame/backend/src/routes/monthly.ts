import { Router } from 'express';
import { z } from 'zod';
import { json, row, rows, pool } from '../db';
import { cached, clearCache } from '../lib/cache';
import { MONTHLY_NIGHT_RATE } from '../billing';
import { asyncH, HttpError, logAdmin, monthlyDocId, normalizePlate, serialize } from '../lib/util';
import { canAccessLot, lotScope, requireAdmin } from '../middleware';

/**
 * Monthly payers: vehicles that pay once a month instead of per visit.
 * Only admins can add or remove them. When a registered plate is checked in, the session is tagged MONTHLY
 * automatically and nothing is charged for the visit.
 */
const r = Router();

const dto = (m: any) => serialize({
  id: m.id, lotId: m.lot_id, lotName: m.lot_name, plate: m.plate, ownerName: m.owner_name, ownerPhone: m.owner_phone,
  paidUntil: m.paid_until, createdAt: m.created_at, updatedAt: m.updated_at, updatedBy: m.updated_by,
});

// ---- list (attendants get their own lot; the phone keeps a copy so the tag also works offline) --------------
r.get('/', asyncH(async (req, res) => {
  const u = req.user!;
  const lotId = u.role === 'attendant' ? u.lotId : (req.query.lotId as string | undefined);
  if (lotId && !canAccessLot(u, lotId)) throw new HttpError(403, 'You do not manage that parking lot');
  const scope = lotScope(u);
  const out = await cached(`monthly|${scope ? scope.join(',') : '*'}|${lotId ?? ''}`, 30 * 60_000, async () => {
    const where: string[] = []; const p: unknown[] = [];
    if (lotId) { p.push(lotId); where.push(`lot_id = $${p.length}`); }
    if (scope) { p.push(scope); where.push(`lot_id = any($${p.length}::text[])`); }
    const list = await rows(`select * from monthly_plates ${where.length ? 'where ' + where.join(' and ') : ''} order by plate`, p);
    return list.map(dto);
  });
  res.json(out);
}));

// ---- monthly bills ----------------------------------------------------------------------------------------------
// A monthly vehicle is billed UGX 2,000 for every day of the month (31 days = 62,000, February 28 = 56,000). The admin can
// edit the total of any month (for example when the car did not stay on some days) and mark the month as paid.
const monthRe = /^\d{4}-(0[1-9]|1[0-2])$/;
const daysInMonth = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

r.get('/bills', requireAdmin, asyncH(async (req, res) => {
  const u = req.user!;
  const now = new Date();
  const month = String(req.query.month ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  if (!monthRe.test(month)) throw new HttpError(400, 'Choose a valid month');
  const lotId = (req.query.lotId as string | undefined) || undefined;
  if (lotId && !canAccessLot(u, lotId)) throw new HttpError(403, 'You do not manage that parking lot');
  const scope = lotScope(u);
  const where: string[] = []; const p: unknown[] = [];
  if (lotId) { p.push(lotId); where.push(`lot_id = $${p.length}`); }
  if (scope) { p.push(scope); where.push(`lot_id = any($${p.length}::text[])`); }
  const list = await rows(`select * from monthly_plates ${where.length ? 'where ' + where.join(' and ') : ''} order by lot_name, plate`, p);
  const days = daysInMonth(month);
  const computed = days * MONTHLY_NIGHT_RATE;
  const items = list.map((m: any) => {
    const b = (m.bills ?? {})[month] ?? {};
    const edited = typeof b.total === 'number';
    return serialize({
      id: m.id, lotId: m.lot_id, lotName: m.lot_name, plate: m.plate, ownerName: m.owner_name, ownerPhone: m.owner_phone, paidUntil: m.paid_until,
      computed, total: edited ? b.total : computed, edited, note: b.note ?? null, paid: b.paid === true, paidAt: b.paidAt ?? null,
    });
  });
  res.json({
    month, days, ratePerDay: MONTHLY_NIGHT_RATE, computed, items,
    total: items.reduce((t: number, i: any) => t + i.total, 0),
    paidTotal: items.filter((i: any) => i.paid).reduce((t: number, i: any) => t + i.total, 0),
  });
}));

r.post('/:id/bill', requireAdmin, asyncH(async (req, res) => {
  const b = z.object({
    month: z.string().regex(monthRe),
    total: z.number().int().min(0).max(100_000_000).nullable().optional(), // null = back to days x 2,000
    note: z.string().max(200).nullable().optional(),
    paid: z.boolean().optional(),
  }).parse(req.body);
  const u = req.user!;
  const m = await row('select * from monthly_plates where id = $1', [req.params.id]);
  if (!m) throw new HttpError(404, 'Not found');
  if (!canAccessLot(u, m.lot_id)) throw new HttpError(403, 'You do not manage that parking lot');
  const bills: Record<string, any> = { ...(m.bills ?? {}) };
  const cur: Record<string, any> = { ...(bills[b.month] ?? {}) };
  const parts: string[] = [];
  if (b.total !== undefined) {
    if (b.total === null) { delete cur.total; parts.push('reset the total'); } else { cur.total = b.total; parts.push(`set the total to UGX ${b.total.toLocaleString('en-US')}`); }
  }
  if (b.note !== undefined) { if (b.note) cur.note = b.note; else delete cur.note; }
  if (b.paid !== undefined) {
    cur.paid = b.paid;
    if (b.paid) { cur.paidAt = new Date().toISOString(); cur.by = { uid: u.uid, name: u.name }; parts.push('marked it paid'); } else { delete cur.paidAt; parts.push('marked it not paid'); }
  }
  bills[b.month] = cur;
  await pool.query('update monthly_plates set bills = $2::jsonb, updated_at = now() where id = $1', [m.id, json(bills)]);
  await logAdmin(u, `${m.plate} monthly bill ${b.month}: ${parts.join(', ') || 'updated the note'}`, { plate: m.plate, lotId: m.lot_id, lotName: m.lot_name });
  clearCache();
  res.json({ ok: true });
}));

// ---- add, or renew (same plate again just updates it) -----------------------------------------------------------
r.post('/', requireAdmin, asyncH(async (req, res) => {
  const b = z.object({
    lotId: z.string().min(1),
    plate: z.string().min(1).max(60),
    ownerName: z.string().max(80).nullable().optional(),
    ownerPhone: z.string().max(30).nullable().optional(),
    paidUntil: z.string().datetime().nullable().optional(), // last day the month is paid for; empty = no end date
  }).parse(req.body);
  const u = req.user!;
  if (!canAccessLot(u, b.lotId)) throw new HttpError(403, 'You do not manage that parking lot');
  const lot = await row('select name from lots where id = $1', [b.lotId]);
  if (!lot) throw new HttpError(404, 'Parking lot not found');
  const plate = normalizePlate(b.plate);
  if (plate.length < 1 || plate.length > 30) throw new HttpError(400, 'Number plate must be 1 to 30 letters/digits');

  const id = monthlyDocId(b.lotId, plate);
  const existed = !!(await row('select 1 from monthly_plates where id = $1', [id]));
  await pool.query(
    `insert into monthly_plates (id, lot_id, lot_name, plate, owner_name, owner_phone, paid_until, created_at, updated_at, updated_by)
     values ($1,$2,$3,$4,$5,$6,$7, now(), now(), $8::jsonb)
     on conflict (id) do update set lot_name = excluded.lot_name, owner_name = excluded.owner_name, owner_phone = excluded.owner_phone,
       paid_until = excluded.paid_until, updated_at = now(), updated_by = excluded.updated_by`,
    [id, b.lotId, lot.name, plate, b.ownerName ? b.ownerName : null, b.ownerPhone ? b.ownerPhone.trim() : null, b.paidUntil ? new Date(b.paidUntil) : null, json({ uid: u.uid, name: u.name })],
  );
  await logAdmin(u, `${existed ? 'renewed' : 'added'} monthly payer ${plate}`, { plate, lotId: b.lotId, lotName: lot.name });
  clearCache();
  res.status(existed ? 200 : 201).json({ ok: true });
}));

// ---- remove ---------------------------------------------------------------------------------------------------
r.delete('/:id', requireAdmin, asyncH(async (req, res) => {
  const m = await row('select * from monthly_plates where id = $1', [req.params.id]);
  if (!m) throw new HttpError(404, 'Not found');
  if (!canAccessLot(req.user!, m.lot_id)) throw new HttpError(403, 'You do not manage that parking lot');
  await pool.query('delete from monthly_plates where id = $1', [req.params.id]);
  clearCache();
  await logAdmin(req.user!, `removed monthly payer ${m.plate}`, { plate: m.plate, lotId: m.lot_id, lotName: m.lot_name });
  res.json({ ok: true });
}));

export default r;
