import { rows } from '../db';
import { sessionFee } from '../billing';

/**
 * A "session" (the day the cash is counted in) runs from 8 PM to 1 PM the next day, East Africa time (TZ_OFFSET_HOURS,
 * default 3). Every vehicle belongs to the session it was checked in during, even at 1 AM or 2 AM. Cash received for a
 * vehicle counts in that session while it is still the current one. Money that comes in later, when the vehicle's session
 * is already over (a debt being paid, or one more billed day), counts in the session that is "today" when it is received.
 *
 * A vehicle checked in between 1 PM and 8 PM (when no session is running) belongs to the session that starts at 8 PM that day.
 *
 * sessions.day_start / payments.day_start = the start (8 PM) of the session a vehicle / payment belongs to.
 */
export const SESSION_START_HOUR = 20;
export const SESSION_END_HOUR = 13;
export const SESSION_MS = 17 * 3600_000; // 8 PM -> 1 PM

const offsetMs = () => Number(process.env.TZ_OFFSET_HOURS ?? 3) * 3600_000;

/** Start (as a time in ms) of the session that the moment `ms` belongs to. */
export function sessionDayStart(ms: number): number {
  const off = offsetMs();
  const l = new Date(ms + off); // the clock on the wall in Uganda
  const day = l.getUTCHours() < SESSION_END_HOUR ? l.getUTCDate() - 1 : l.getUTCDate();
  return Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), day, SESSION_START_HOUR) - off;
}

/** Which session does a vehicle checked in at `entryMs` belong to? */
export async function resolveDayStart(_lotId: string, entryMs: number): Promise<Date> {
  return new Date(sessionDayStart(entryMs));
}

/**
 * The session a payment counts in (payments.day_start).
 * - Received during the vehicle's own session (or the vehicle belongs to a later one): that session.
 * - Received after the vehicle's session is over (a debt, or another billed day): in the current session ("today"). That is
 *   the session before the running one while any of its paid vehicles is still parked (it stays "today" until the Parked
 *   screen is empty), otherwise the running one. `paidUpAndParked` says the vehicle itself will be fully paid and still
 *   parked once this payment is recorded, which also keeps its own session "today".
 */
export async function paymentDayStart(
  lotId: string, sessionId: string, sessionDayMs: number, atMs: number, paidUpAndParked: boolean, c?: any,
): Promise<Date> {
  const w = sessionDayStart(atMs);
  if (sessionDayMs >= w) return new Date(sessionDayMs);
  if (w !== sessionDayStart(Date.now())) return new Date(w); // an old payment synced late: the session it was taken in
  const prev = sessionDayStart(w - 12 * 3600_000);
  if (sessionDayMs === prev && paidUpAndParked) return new Date(prev);
  const nowMs = Date.now();
  const parked = await rows(`select * from sessions where lot_id = $1 and status = 'parked' and day_start = $2 and id <> $3`, [lotId, new Date(prev), sessionId], c);
  if (parked.some((p: any) => sessionFee(p, nowMs).amount - (p.paid_amount ?? 0) <= 0)) return new Date(prev);
  return new Date(w);
}
