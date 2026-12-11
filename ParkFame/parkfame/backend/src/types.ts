export type VehicleSize = 'motorcycle' | 'small';
export const VEHICLE_SIZES: VehicleSize[] = ['motorcycle', 'small'];

export type ParkingType = 'standard' | 'day';
export const PARKING_TYPES: ParkingType[] = ['standard', 'day'];

export interface SizeRate { label: string; ratePerBlock: number }

export interface RateConfig {
  currency: 'UGX';
  blockHours: number;
  graceMinutes: number;
  overstayHours?: number;
  bikeLongStayDays?: number;
  bikeLongStayBlockHours?: number;
  sizes: Record<VehicleSize, SizeRate>;
}

export interface AppUser {
  uid: string;
  name: string;
  email: string;
  role: 'admin' | 'attendant';
  lotId: string | null;
  active: boolean;
  /** Admins only: the lots this admin manages. null/undefined = every lot (main admin). */
  lotIds?: string[] | null;
}

// Lets the code use `req.user` on Express requests.
declare global {
  namespace Express {
    interface Request { user?: AppUser }
  }
}
