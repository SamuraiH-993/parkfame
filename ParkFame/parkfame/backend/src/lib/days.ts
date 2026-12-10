import { rows, tx } from '../db';

/**
 * A "day" is an 18-hour window that STARTS when a vehicle is logged in (it does not follow midnight).
 * The first vehicle logged in after a day has ended starts the next day. Bikes and cars follow the same rule.
 * Every vehicle belongs to the day it was logged in, and all the cash received for it (at check-in or later)
 * counts in that day's total.
 *
 * lots.day_start = when the latest day of that lot started. sessions.day_start = the day a vehicle belongs to.
 */
export const DAY_HOURS = 18;
export const DAY_MS = DAY_HOURS * 3600_000;

/** Which day does a vehicle logged in at `entryMs` belong to? Starts a new day when the last one has ended. */
export async function resolveDayStart(lotId: string, entryMs: number): Promise<Date> {
  const found = await tx(async (c) => {
    // FOR UPDATE: two phones checking in at the same moment cannot both start a new day
    const lot = (await c.query('select day_start from lots where id = $1 for update', [lotId])).rows[0];
    const cur: number | null = lot?.day_start ? (lot.day_start as Date).getTime() : null;
    if (cur === null || entryMs >= cur + DAY_MS) {
      await c.query('update lots set day_start = $2 where id = $1', [lotId, new Date(entryMs)]); // this vehicle starts a new day
      return entryMs;
    }
    return entryMs >= cur ? cur : null; // null = earlier than the latest day (late offline sync / back-dated)
  });
  if (found !== null) return new Date(found);

  // Earlier than the latest day: join the day of the closest earlier check-in if that day still covers this time.
  const near = await rows(
    `select entry_at, day_start from sessions
     where lot_id = $1 and day_start is not null and entry_at >= $2 and entry_at <= $3`,
    [lotId, new Date(entryMs - DAY_MS), new Date(entryMs)],
  );
  let best: { e: number; d: number } | null = null;
  for (const x of near) {
    const e = (x.entry_at as Date).getTime();
    const d = (x.day_start as Date).getTime();
    if (d <= entryMs && entryMs < d + DAY_MS && (!best || e > best.e)) best = { e, d };
  }
  return new Date(best ? best.d : entryMs);
}
