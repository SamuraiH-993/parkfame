import { RateConfig, ParkingType, VehicleSize } from './types';

/** Fixed tariff (UGX per day): motorcycle 1,000 and car 2,000. */
export const FIXED_RATES: Record<VehicleSize, number> = { motorcycle: 1000, small: 2000 };
export const DAY_PARKING_FLAT = 1000;
/**
 * A vehicle's "day" starts the moment it is checked in and lasts 18 hours. After 18 hours a new day starts for that
 * vehicle and the rate is charged again. There is no grace period: the first day is due from the first minute.
 */
export const DAY_HOURS = 18;
export const DAY_MINUTES = DAY_HOURS * 60;
/** For the first 30 days every day is 18 hours. After 30 days the days become 24 hours. */
export const LONG_STAY_DAYS = 30;
export const LONG_STAY_MINUTES = LONG_STAY_DAYS * 1440;
/** A monthly car is billed this much for every day of the month (see the Monthly vehicles screen). */
export const MONTHLY_NIGHT_RATE = 2000;

export function defaultRates(): RateConfig {
  return {
    currency: 'UGX',
    blockHours: DAY_HOURS,
    graceMinutes: 0,
    overstayHours: 0,
    bikeLongStayDays: 7,
    bikeLongStayBlockHours: 24,
    sizes: {
      motorcycle: { label: 'Motorcycle', ratePerBlock: FIXED_RATES.motorcycle },
      small: { label: 'Car', ratePerBlock: FIXED_RATES.small },
    },
  };
}

/** Returns the rates with the fixed tariff forced in (18-hour days, no grace), whatever older rates were stored. */
export function applyFixedRates(rates: any): RateConfig {
  const d = defaultRates();
  return {
    ...d,
    ...rates,
    blockHours: DAY_HOURS,
    graceMinutes: 0,
    overstayHours: 0,
    sizes: {
      motorcycle: { label: rates?.sizes?.motorcycle?.label ?? d.sizes.motorcycle.label, ratePerBlock: FIXED_RATES.motorcycle },
      small: { label: rates?.sizes?.small?.label ?? d.sizes.small.label, ratePerBlock: FIXED_RATES.small },
    },
  };
}

/**
 * Fee for a stay: one rate for every started 18-hour day, counted from the moment of check-in (no grace period).
 * 0-18h = 1 day, 18h 1min-36h = 2 days, and so on. After 30 days every further day is 24 hours.
 * Flat day parking is a single flat fee.
 * `cfg` is kept so older callers still compile; the day length is fixed and does not depend on stored rates.
 */
export function calcFee(entryMs: number, exitMs: number, size: VehicleSize, _cfg: RateConfig, parkingType: ParkingType = 'standard') {
  const minutes = Math.max(0, Math.ceil((exitMs - entryMs) / 60000));
  if (parkingType === 'day') return { minutes, blocks: 1, amount: DAY_PARKING_FLAT };
  const rate = FIXED_RATES[size] ?? FIXED_RATES.small; // older records of other vehicle types bill as a car
  const shortDays = Math.min(Math.max(1, Math.ceil(minutes / DAY_MINUTES)), LONG_STAY_MINUTES / DAY_MINUTES); // 18-hour days
  const longDays = minutes > LONG_STAY_MINUTES ? Math.ceil((minutes - LONG_STAY_MINUTES) / 1440) : 0; // 24-hour days after 30 days
  const blocks = shortDays + longDays;
  return { minutes, blocks, amount: blocks * rate };
}

/**
 * Fee for a whole stay. The first day is always due from the moment of check-in (never less than one day).
 * Monthly cars owe nothing per visit: they are billed once a month (days in the month x UGX 2,000) on the Monthly vehicles screen.
 */
export function stayFee(entryMs: number, endMs: number, size: VehicleSize, cfg: RateConfig,
  parkingType: ParkingType = 'standard', monthly = false) {
  const end = Math.max(endMs, entryMs + 60000);
  if (monthly && parkingType !== 'day') {
    const minutes = Math.ceil((end - entryMs) / 60000);
    const nights = Math.max(1, Math.ceil(minutes / 1440));
    return { minutes, blocks: nights, amount: 0 }; // billed monthly, not per visit
  }
  return calcFee(entryMs, end, size, cfg, parkingType);
}

/**
 * Fee of a stored `sessions` row up to `endMs`. A normal vehicle (not monthly, not day parking) that has `billed_days` is
 * charged ONLY for the days that were billed: day 1 at check-in, then one more day each time staff bill it again after a
 * day has ended. Nothing is added automatically. Rows without `billed_days` (monthly, day parking) use the time-based fee.
 */
export function sessionFee(s: any, endMs: number) {
  const entryMs = (s.entry_at as Date).getTime();
  const parkingType: ParkingType = s.parking_type ?? 'standard';
  const monthly = s.monthly === true;
  if (s.billed_days != null && !monthly && parkingType !== 'day') {
    const minutes = Math.max(0, Math.ceil((Math.max(endMs, entryMs + 60000) - entryMs) / 60000));
    const days = Math.max(1, Number(s.billed_days));
    const rate = FIXED_RATES[s.size as VehicleSize] ?? FIXED_RATES.small;
    return { minutes, blocks: days, amount: days * rate };
  }
  return stayFee(entryMs, endMs, s.size, s.rates as RateConfig, parkingType, monthly);
}

/** When the days billed so far are over (the moment staff may bill the next day). null = this vehicle is not billed by hand. */
export function billedUntilMs(s: any): number | null {
  if (s.billed_days == null || s.monthly === true || (s.parking_type ?? 'standard') === 'day') return null;
  return (s.entry_at as Date).getTime() + Number(s.billed_days) * DAY_MINUTES * 60000;
}
