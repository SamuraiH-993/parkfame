import { RateConfig, ParkingType, VehicleSize } from './types';

/** Fixed tariff (UGX per block): bike 1,000 and car 2,000. */
export const FIXED_RATES: Record<VehicleSize, number> = { motorcycle: 1000, small: 2000 };
export const DAY_PARKING_FLAT = 1000;
export const LONG_STAY_DAYS = 30;
/** A monthly car pays this much for every night (every started 24 hours). */
export const MONTHLY_NIGHT_RATE = 2000;

export function defaultRates(): RateConfig {
  return {
    currency: 'UGX',
    blockHours: 12,
    graceMinutes: 10,
    overstayHours: 6,
    bikeLongStayDays: 7,
    bikeLongStayBlockHours: 24,
    sizes: {
      motorcycle: { label: 'Motorcycle', ratePerBlock: FIXED_RATES.motorcycle },
      small: { label: 'Car', ratePerBlock: FIXED_RATES.small },
    },
  };
}

/** Returns the rates with the fixed tariff forced in, whatever older rates were stored. */
export function applyFixedRates(rates: any): RateConfig {
  const d = defaultRates();
  return {
    ...d,
    ...rates,
    sizes: {
      motorcycle: { label: rates?.sizes?.motorcycle?.label ?? d.sizes.motorcycle.label, ratePerBlock: FIXED_RATES.motorcycle },
      small: { label: rates?.sizes?.small?.label ?? d.sizes.small.label, ratePerBlock: FIXED_RATES.small },
    },
  };
}

/** Grace, 6h late-pickup window after each block, 24h blocks after 30 days, flat day parking. */
export function calcFee(entryMs: number, exitMs: number, size: VehicleSize, cfg: RateConfig, parkingType: ParkingType = 'standard') {
  const minutes = Math.max(0, Math.ceil((exitMs - entryMs) / 60000));
  if (parkingType === 'day') return { minutes, blocks: 1, amount: DAY_PARKING_FLAT };
  if (minutes <= cfg.graceMinutes) return { minutes, blocks: 0, amount: 0 };
  const rate = FIXED_RATES[size] ?? FIXED_RATES.small; // older records of other vehicle types bill as a car
  const blockMin = (cfg.blockHours || 12) * 60;
  const windowMin = Math.round((cfg.overstayHours ?? 6) * 60);
  const longMin = 24 * 60;
  const stdBlocks = 1 + Math.max(0, Math.ceil((minutes - windowMin) / blockMin) - 1);
  const stdMax = Math.ceil((LONG_STAY_DAYS * 1440) / blockMin);
  const paidUntil = stdMax * blockMin;
  const longBlocks = minutes > paidUntil + windowMin ? Math.ceil((minutes - paidUntil - windowMin) / longMin) : 0;
  const blocks = Math.min(stdBlocks, stdMax) + longBlocks;
  return { minutes, blocks, amount: blocks * rate };
}

/**
 * Fee for a whole stay. Customers pay when they check in, so the first block is always due:
 * no free grace and never less than one block. Monthly cars: UGX 2,000 per night.
 */
export function stayFee(entryMs: number, endMs: number, size: VehicleSize, cfg: RateConfig,
  parkingType: ParkingType = 'standard', monthly = false) {
  const end = Math.max(endMs, entryMs + 60000);
  if (monthly && parkingType !== 'day') {
    const minutes = Math.ceil((end - entryMs) / 60000);
    const nights = Math.max(1, Math.ceil(minutes / 1440));
    return { minutes, blocks: nights, amount: nights * MONTHLY_NIGHT_RATE };
  }
  return calcFee(entryMs, end, size, { ...cfg, graceMinutes: 0 }, parkingType);
}
