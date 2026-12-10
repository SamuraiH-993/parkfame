import { Router } from 'express';
import { z } from 'zod';
import { json, row, rows, pool } from '../db';
import { cached, clearCache } from '../lib/cache';
import { asyncH, HttpError, logAdmin, monthlyDocId, normalizePlate, serialize } from '../lib/util';
import { canAccessLot, lotScope, requireAdmin } from '../middleware';

/**
 * Monthly payers: vehicles that pay once a month instead of per visit.
 * Only admins can add or remove them. When a registered plate is checked in, the session is tagged MONTHLY
 * automatically and nothing is charged for the visit.
 */
const r = Router();

const dto = (m: any) => serialize({
  id: m.id, lotId: m.lot_id, lotName: m.lot_name, plate: m.plate, ownerName: m.owner_name,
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

// ---- add, or renew (same plate again just updates it) -----------------------------------------------------------
r.post('/', requireAdmin, asyncH(async (req, res) => {
  const b = z.object({
    lotId: z.string().min(1),
    plate: z.string().min(3).max(24),
    ownerName: z.string().max(80).nullable().optional(),
    paidUntil: z.string().datetime().nullable().optional(), // last day the month is paid for; empty = no end date
  }).parse(req.body);
  const u = req.user!;
  if (!canAccessLot(u, b.lotId)) throw new HttpError(403, 'You do not manage that parking lot');
  const lot = await row('select name from lots where id = $1', [b.lotId]);
  if (!lot) throw new HttpError(404, 'Parking lot not found');
  const plate = normalizePlate(b.plate);
  if (plate.length < 3 || plate.length > 20) throw new HttpError(400, 'Number plate must be 3 to 20 letters/digits');

  const id = monthlyDocId(b.lotId, plate);
  const existed = !!(await row('select 1 from monthly_plates where id = $1', [id]));
  await pool.query(
    `insert into monthly_plates (id, lot_id, lot_name, plate, owner_name, paid_until, created_at, updated_at, updated_by)
     values ($1,$2,$3,$4,$5,$6, now(), now(), $7::jsonb)
     on conflict (id) do update set lot_name = excluded.lot_name, owner_name = excluded.owner_name,
       paid_until = excluded.paid_until, updated_at = now(), updated_by = excluded.updated_by`,
    [id, b.lotId, lot.name, plate, b.ownerName ? b.ownerName : null, b.paidUntil ? new Date(b.paidUntil) : null, json({ uid: u.uid, name: u.name })],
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
