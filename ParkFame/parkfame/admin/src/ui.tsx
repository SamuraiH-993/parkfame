import { ReactNode } from 'react';
import { Size, sizeLabel } from './lib';

/* ------------------------------------------------------------------ icons (inline SVG, no extra packages) */
const PATHS: Record<string, ReactNode> = {
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  car: <><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" /><circle cx="7" cy="17" r="2" /><path d="M9 17h6" /><circle cx="17" cy="17" r="2" /></>,
  motorcycle: <><circle cx="18.5" cy="17.5" r="3.5" /><circle cx="5.5" cy="17.5" r="3.5" /><circle cx="15" cy="5" r="1" /><path d="M12 17.5V14l-3-3 4-3 2 3h2" /></>,
  activity: <path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" />,
  pin: <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></>,
  plus: <path d="M5 12h14M12 5v14" />,
  search: <><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></>,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  check: <path d="M20 6 9 17l-5-5" />,
  alert: <><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></>,
  history: <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></>,
  cash: <><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2" /><path d="M6 12h.01M18 12h.01" /></>,
  shield: <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />,
  edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" /></>,
  lock: <><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
  park: <path d="M9 17V7h4a3 3 0 0 1 0 6H9" />,
};

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

export const VehicleIcon = ({ size, px = 18 }: { size?: Size | string | null; px?: number }) => <Icon name={size === 'motorcycle' ? 'motorcycle' : 'car'} size={px} />;

/* ------------------------------------------------------------------ brand */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <span className="logomark" style={{ width: size, height: size, borderRadius: size * 0.3 }}>
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 64 64" fill="none" stroke="#0B1730" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 47V17h10a9 9 0 0 1 0 18H24" />
      </svg>
    </span>
  );
}

export const Wordmark = ({ size = 22 }: { size?: number }) => (
  <span className="wordmark" style={{ fontSize: size }}>Park<b>Fame</b></span>
);

/** Full-screen splash (same look as the page shown before the app loads, and as the mobile app's splash). */
export function Splash({ note }: { note?: string }) {
  return (
    <div className="boot again" role="status" aria-live="polite">
      <div className="mark"><LogoMark size={84} /></div>
      <div className="word">Park<b>Fame</b></div>
      <div className="tag">{note ?? 'Smart parking, simplified'}</div>
      <div className="bar"><i /></div>
    </div>
  );
}

/* ------------------------------------------------------------------ small building blocks */
export type Tone = 'neutral' | 'ok' | 'danger' | 'warn' | 'accent';
export const Tag = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => <span className={`tag ${tone}`}>{children}</span>;

export const Err = ({ msg }: { msg: string }) => (msg ? <div className="err" role="alert"><Icon name="alert" size={16} /> {msg}</div> : null);

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="pagehead">
      <div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>
      {children && <div className="pagehead-actions">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, tone, icon }: { label: string; value: ReactNode; tone?: Tone; icon?: string }) {
  return (
    <div className="stat">
      <span>{icon && <Icon name={icon} size={14} />}{label}</span>
      <b className={tone ?? ''}>{value}</b>
    </div>
  );
}

export const Empty = ({ icon = 'car', text }: { icon?: string; text: string }) => (
  <div className="empty"><Icon name={icon} size={28} /><span>{text}</span></div>
);

export function Modal({ title, onClose, children, wide }: { title?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="modal" onClick={onClose}>
      <div className={`box${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="box-head">
          <h2>{title}</h2>
          <button type="button" className="iconbtn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);

/** Motorcycle / Car picker (same two choices, same words, as the mobile app). */
export function VehiclePick({ value, onChange }: { value: Size; onChange: (s: Size) => void }) {
  return (
    <div className="vpick">
      {(['motorcycle', 'small'] as Size[]).map((s) => (
        <button type="button" key={s} className={value === s ? 'on' : ''} onClick={() => onChange(s)}>
          <VehicleIcon size={s} px={26} /><span>{sizeLabel(s)}</span>
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button type="button" key={o.value} role="tab" aria-selected={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}
