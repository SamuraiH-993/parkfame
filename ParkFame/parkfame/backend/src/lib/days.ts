/**
 * A "session" (the day the cash is counted in) runs from 8 PM to 1 PM the next day, East Africa time (TZ_OFFSET_HOURS,
 * default 3). Every vehicle belongs to the session it was checked in during, even at 1 AM or 2 AM, and all the cash
 * received for it (at check-in or later) counts in that session's total.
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
