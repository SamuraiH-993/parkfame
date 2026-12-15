import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

export const API = ((import.meta.env.VITE_API_URL as string) || '').replace(/\/$/, '');

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any).error || `Request failed (${res.status})`);
  return data as T;
}

export type Size = 'motorcycle' | 'small'; // motorcycle and car only
export const SIZES: Size[] = ['motorcycle', 'small'];
export type ParkingType = 'standard' | 'day';
export interface Rates { currency: 'UGX'; blockHours: number; graceMinutes: number; overstayHours?: number; sizes: Record<Size, { label: string; ratePerBlock: number }> }
export interface Lot { id: string; name: string; address: string; capacity: number; active: boolean; rates: Rates }
export interface Session {
  id: string; lotId: string; lotName: string; plate: string; size: Size; status: 'parked' | 'exited';
  ownerName?: string | null; ownerPhone?: string | null; hasPhoto: boolean;
  entryAt: string; dayStart?: string | null; exitAt?: string | null; amount?: number | null; minutes?: number | null; blocks?: number | null;
  paymentMethod?: string | null; backdated?: boolean; monthly?: boolean; paidAmount?: number; unpaid?: boolean; parkingType?: ParkingType; billedDays?: number | null; payments?: { amount: number; at: string; upfrontDays?: number }[]; plateSource?: 'scan' | 'manual'; detectedPlate?: string | null; rates: Rates; checkedInBy?: { name: string }; checkedOutBy?: { name: string } | null;
}
export interface Activity { id: string; type: 'CHECK_IN' | 'CHECK_OUT' | 'PAYMENT' | 'LOGIN' | 'ADMIN'; message: string; plate?: string; userName: string; lotId?: string; lotName?: string; flagged?: boolean; at: string }

/** Same words as the mobile app. */
export const sizeLabel = (size?: string | null) => (size === 'motorcycle' ? 'Motorcycle' : 'Car');

export const money = (n?: number | null) => `UGX ${Math.round(n ?? 0).toLocaleString('en-US')}`;
export const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-';
/** Days paid upfront at check-in (0 = none). */
export const upfrontDays = (s: Session) => Math.max(0, ...(s.payments ?? []).map((p) => p.upfrontDays ?? 0));
export const upfrontAmount = (s: Session) => (s.payments ?? []).filter((p) => (p.upfrontDays ?? 0) > 1).reduce((t, p) => t + p.amount, 0);
/** The day (8 PM to 1 PM session) a record belongs to, as a label like "Sun, 13 Dec" in East Africa time. */
export const sessionDayLabel = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Kampala' }) : '-';
export function duration(mins: number) {
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  return [d ? `${d}d` : '', h ? `${h}h` : '', `${m}m`].filter(Boolean).join(' ');
}
/** Fixed tariff, enforced by the server: motorcycle 1,000 and car 2,000 per day. */
export const FIXED_RATES: Record<Size, number> = { motorcycle: 1000, small: 2000 };
export const DAY_PARKING_FLAT = 1000;
/** A vehicle's day starts when it is checked in and lasts 18 hours. A new day then starts and is charged again. No grace period. */
export const DAY_HOURS = 18;
export const DAY_MINUTES = DAY_HOURS * 60;
/** For the first 30 days every day is 18 hours. After 30 days the days become 24 hours. */
export const LONG_STAY_DAYS = 30;
export const LONG_STAY_MINUTES = LONG_STAY_DAYS * 1440;
/** A monthly car pays this much for every night (every started 24 hours). */
export const MONTHLY_NIGHT_RATE = 2000;

/** Same rules as the backend: one rate for every started 18-hour day counted from check-in, flat day parking. */
export function calcFee(entryMs: number, exitMs: number, size: Size, _cfg: Rates, parkingType: ParkingType = 'standard') {
  const minutes = Math.max(0, Math.ceil((exitMs - entryMs) / 60000));
  if (parkingType === 'day') return { minutes, blocks: 1, amount: DAY_PARKING_FLAT };
  const rate = FIXED_RATES[size] ?? FIXED_RATES.small; // older records of other vehicle types bill as a car
  const shortDays = Math.min(Math.max(1, Math.ceil(minutes / DAY_MINUTES)), LONG_STAY_MINUTES / DAY_MINUTES);
  const longDays = minutes > LONG_STAY_MINUTES ? Math.ceil((minutes - LONG_STAY_MINUTES) / 1440) : 0;
  const blocks = shortDays + longDays;
  return { minutes, blocks, amount: blocks * rate };
}

/** Fee for a whole stay (same as the backend `stayFee`). The first day is always due from the moment of check-in. */
export function stayFee(entryMs: number, endMs: number, size: Size, cfg: Rates, parkingType: ParkingType = 'standard', monthly = false) {
  const end = Math.max(endMs, entryMs + 60000);
  if (monthly && parkingType !== 'day') {
    const minutes = Math.ceil((end - entryMs) / 60000);
    const nights = Math.max(1, Math.ceil(minutes / 1440));
    return { minutes, blocks: nights, amount: 0 }; // monthly vehicles are billed once a month (Monthly vehicles page)
  }
  return calcFee(entryMs, end, size, cfg, parkingType);
}

/** What a vehicle costs: the final fee once it left, the live fee while it is parked. */
export function feeOf(s: Session, nowMs = Date.now()) {
  if (s.status === 'exited') return s.amount ?? 0;
  // a normal vehicle is charged only for the days billed (day 1 at check-in, then one more each time staff bill it again)
  if (s.billedDays != null && s.monthly !== true && (s.parkingType ?? 'standard') !== 'day') return Math.max(1, s.billedDays) * (FIXED_RATES[s.size] ?? FIXED_RATES.small);
  return stayFee(new Date(s.entryAt).getTime(), nowMs, s.size, s.rates, s.parkingType ?? 'standard', s.monthly === true).amount;
}
/** When the days billed so far are over (then staff may bill the next day). null = not billed day by day. */
export function billedUntil(s: Session): number | null {
  if (s.billedDays == null || s.monthly === true || (s.parkingType ?? 'standard') === 'day') return null;
  return new Date(s.entryAt).getTime() + s.billedDays * DAY_MINUTES * 60000;
}
/** What the vehicle still owes (0 = paid in full). */
export const balanceOf = (s: Session, nowMs = Date.now()) => Math.max(0, feeOf(s, nowMs) - (s.paidAmount ?? 0));

/** Auto-refreshing fetch: the admin sees mobile-app activity within seconds */
export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const ref = useRef(fn);
  ref.current = fn;
  const reload = useCallback(async () => {
    try { setData(await ref.current()); setError(''); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    setLoading(true);
    reload();
    const t = setInterval(reload, ms);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, reload, ...deps]);
  return { data, error, loading, reload };
}

/** The super admin (the owner) has no list of lots: they see every parking lot. A lot admin only sees their own lots. */
export const isMain = (u: { lotIds?: string[] | null } | null) => !!u && !Array.isArray(u.lotIds);
export const roleLabel = (u: { role: string; lotIds?: string[] | null }) =>
  u.role === 'attendant' ? 'Attendant' : Array.isArray(u.lotIds) ? 'Lot admin' : 'Super admin';
