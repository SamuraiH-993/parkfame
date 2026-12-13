import { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { Db, pool, row } from '../db';
import { applyFixedRates } from '../billing';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const asyncH = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res, next).catch(next); };

export interface ActivityInput {
  type: string; message: string;
  userId?: string | null; userName?: string | null; lotId?: string | null; lotName?: string | null;
  plate?: string | null; sessionId?: string | null; amount?: number | null; flagged?: boolean; at?: Date;
}

/** Writes one line of the Live Activity feed. Pass a transaction client as `c` to save it together with other changes. */
export async function addActivity(a: ActivityInput, c: Db = pool) {
  await c.query(
    `insert into activity (id, type, message, user_id, user_name, lot_id, lot_name, plate, session_id, amount, flagged, at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [randomUUID(), a.type, a.message, a.userId ?? null, a.userName ?? null, a.lotId ?? null, a.lotName ?? null,
      a.plate ?? null, a.sessionId ?? null, a.amount ?? null, a.flagged ?? false, a.at ?? new Date()],
  );
}

/** Audit trail: shows up in the admin Live Activity feed. */
export async function logAdmin(u: { uid: string; name: string }, message: string,
  extra: { plate?: string; lotId?: string | null; lotName?: string; sessionId?: string } = {}) {
  await addActivity({
    type: 'ADMIN', message: `${u.name}: ${message}`, userId: u.uid, userName: u.name,
    lotId: extra.lotId ?? null, lotName: extra.lotName ?? null, plate: extra.plate ?? null, sessionId: extra.sessionId ?? null,
  });
}

export const normalizePlate = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Monthly payers are kept in the `monthly_plates` table, one row per lot + plate. */
export const monthlyDocId = (lotId: string, plate: string) => `${lotId}_${plate}`;

/** True when this plate is a monthly payer in this lot and its month is still paid at `atMs`. */
export async function isMonthlyPlate(lotId: string, plate: string, atMs: number, c: Db = pool): Promise<boolean> {
  const r = await row('select paid_until from monthly_plates where id = $1', [monthlyDocId(lotId, plate)], c);
  if (!r) return false;
  return !r.paid_until || (r.paid_until as Date).getTime() >= atMs;
}

/** Dates -> ISO strings, recursively (this is what the phone and the admin panel expect). */
export function serialize(data: any): any {
  if (data instanceof Date) return data.toISOString();
  if (Array.isArray(data)) return data.map(serialize);
  if (data && typeof data === 'object') return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, serialize(v)]));
  return data;
}

/** A `sessions` row -> the JSON the apps already know (same field names as before the move to Supabase). */
export function sessionDto(r: any, hasPhoto: boolean = r.photo != null) {
  const rates = r.rates ? applyFixedRates(r.rates) : r.rates;
  // Records from before payment moved to check-in have no paid_amount: a finished stay counts as paid in full, a parked one as not paid.
  const paidAmount: number = r.paid_amount ?? (r.status === 'exited' ? (r.amount ?? 0) : 0);
  return serialize({
    id: r.id, lotId: r.lot_id, lotName: r.lot_name, plate: r.plate, size: r.size,
    parkingType: r.parking_type ?? 'standard', status: r.status, plateSource: r.plate_source, detectedPlate: r.detected_plate,
    ownerName: r.owner_name, ownerPhone: r.owner_phone, entryAt: r.entry_at, backdated: r.backdated, syncedLate: r.synced_late,
    recordedAt: r.recorded_at, exitAt: r.exit_at, amount: r.amount, minutes: r.minutes, blocks: r.blocks,
    paymentMethod: r.payment_method, rates, checkedInBy: r.checked_in_by, checkedOutBy: r.checked_out_by,
    monthly: r.monthly === true, paidAmount, payments: r.payments ?? [], unpaid: r.unpaid === true,
    dayStart: r.day_start, billedDays: r.billed_days ?? null, hasPhoto,
  });
}

/** An `activity` row -> JSON (empty fields are left out, as before). */
export function activityDto(r: any) {
  const o: Record<string, unknown> = {
    id: r.id, type: r.type, message: r.message, userId: r.user_id, userName: r.user_name, lotId: r.lot_id, lotName: r.lot_name,
    plate: r.plate, sessionId: r.session_id, amount: r.amount, flagged: r.flagged, at: r.at,
  };
  for (const k of Object.keys(o)) if (o[k] === null || o[k] === undefined) delete o[k];
  return serialize(o);
}
