import { FormEvent, useState } from 'react';
import { useAuth } from './auth';
import { Activity, Lot, Session, api, balanceOf, billedUntil, duration, FIXED_RATES, fmtDateTime, isMain, money, roleLabel, sessionDayLabel, sizeLabel, upfrontAmount, upfrontDays, usePoll, Size } from './lib';
import { Empty, Err, Field, Icon, Modal, PageHead, Segmented, Stat, Tag, VehicleIcon, VehiclePick } from './ui';

const useLots = () => usePoll(() => api<Lot[]>('/api/lots'), 60_000);

/** Lot filter. Only shown when the account can see more than one parking lot (the super admin, or a lot admin with several). */
function LotSelect({ lots, value, onChange }: { lots: Lot[] | null; value: string; onChange: (id: string) => void }) {
  const { user } = useAuth();
  if (!lots || lots.length < 2) return null;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Parking lot">
      <option value="">{isMain(user) ? 'All parking lots' : 'All my parking lots'}</option>
      {lots.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
    </select>
  );
}

/** One line under the page title that says whose data is on the screen. */
function scopeText(user: { lotIds?: string[] | null } | null, lots: Lot[] | null, lotId: string) {
  const one = lots?.find((l) => l.id === lotId)?.name;
  if (one) return one;
  if (isMain(user)) return 'All parking lots';
  return (lots ?? []).length === 1 ? lots![0].name : 'All my parking lots';
}

// ---------------------------------------------------------------- Dashboard
interface Stats {
  parkedNow: number; checkInsToday: number; checkOutsToday: number; manualEntriesToday: number;
  revenueToday: number; revenue7d: number;
  today: { single: boolean; start: string | null; end: string | null };
  series: { date: string; revenue: number }[];
  byAttendant: { name: string; cars: number; revenue: number }[];
  occupancy: { lotId: string; name: string; capacity: number; parked: number }[];
  demand: { days: number; bucketDays: number; total: number; cars: number; motorcycles: number; backdated: number; perDay: number; series: { date: string; cars: number; motorcycles: number }[] };
}

export function DashboardPage() {
  const { user } = useAuth();
  const { data: lots } = useLots();
  const [lotId, setLotId] = useState('');
  const [days, setDays] = useState('30');
  const qs = new URLSearchParams({ days, ...(lotId ? { lotId } : {}) }).toString();
  const { data: s, error } = usePoll(() => api<Stats>(`/api/stats?${qs}`), 30_000, [qs]);

  const head = (
    <PageHead title="Dashboard" sub={scopeText(user, lots, lotId)}>
      <LotSelect lots={lots} value={lotId} onChange={setLotId} />
    </PageHead>
  );
  if (!s) return <>{head}<Err msg={error} /></>;
  const max = Math.max(1, ...s.series.map((d) => d.revenue));
  const dMax = Math.max(1, ...s.demand.series.map((d) => d.cars + d.motorcycles));
  return (
    <>
      {head}
      <Err msg={error} />
      <div className="grid">
        <Stat icon="car" label="Parked" value={s.parkedNow} />
        <Stat icon="check" label="Check-ins today" value={s.checkInsToday} />
        <Stat icon="logout" label="Left today" value={s.checkOutsToday} />
        <Stat icon="edit" label="Manual entries today" value={s.manualEntriesToday} tone={s.manualEntriesToday > 0 ? 'warn' : undefined} />
        <Stat icon="cash" label="Cash today" value={money(s.revenueToday)} tone="accent" />
        <Stat icon="cash" label="Cash (last 7 days)" value={money(s.revenue7d)} />
      </div>
      <p className="sub" style={{ margin: '-4px 0 16px' }}>
        Today is the current session{s.today.single
          ? (s.today.start && s.today.end
            ? `: ${fmtDateTime(s.today.start)} to ${fmtDateTime(s.today.end)}${Date.now() >= new Date(s.today.end).getTime() ? ' (the session is over; the figures stay until the last paid vehicle of it leaves)' : ''}`
            : '')
          : ' of each parking lot'}. A session starts at 8 PM and ends at 1 PM the next day, so every check-in made in that time, even at 1 AM, counts in the same session.
      </p>

      <div className="card">
        <div className="cardhead">
          <h3>Demand</h3>
          <Segmented value={days} onChange={setDays} options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '365', label: '1 year' }]} />
        </div>
        <div className="grid" style={{ marginBottom: 16 }}>
          <Stat icon="car" label="Vehicles recorded" value={s.demand.total} />
          <Stat icon="car" label="Cars" value={s.demand.cars} />
          <Stat icon="motorcycle" label="Motorcycles" value={s.demand.motorcycles} />
          <Stat icon="history" label="Back-dated vehicles" value={s.demand.backdated} />
          <Stat icon="activity" label="Average per day" value={s.demand.perDay} />
        </div>
        <div className="bars">
          {s.demand.series.map((d) => (
            <div className="barcol" key={d.date} title={`${d.cars} cars, ${d.motorcycles} motorcycles`}>
              <div className="stack">
                <div className="bar b2" style={{ height: `${(d.motorcycles / dMax) * 100}%` }} />
                <div className="bar" style={{ height: `${(d.cars / dMax) * 100}%`, borderRadius: d.motorcycles ? 0 : undefined }} />
              </div>
              {s.demand.series.length > 16 ? '' : d.date.slice(5)}
            </div>
          ))}
        </div>
        <div className="legend">
          <span><i style={{ background: 'var(--accent)' }} />Cars</span>
          <span><i style={{ background: 'var(--blue)' }} />Motorcycles</span>
          {s.demand.bucketDays > 1 && <span>Each bar = {s.demand.bucketDays} days</span>}
        </div>
      </div>

      <div className="card">
        <div className="cardhead"><h3>Cash per session (last 7 days)</h3></div>
        <div className="bars">
          {s.series.map((d) => (
            <div className="barcol" key={d.date} title={money(d.revenue)}>
              <div className="stack"><div className="bar" style={{ height: `${(d.revenue / max) * 100}%` }} /></div>
              {d.date}
            </div>
          ))}
        </div>
      </div>

      <div className="cols">
        <div className="card pad0 wrap">
          <div className="cardhead" style={{ padding: '18px 18px 0' }}><h3>Occupancy</h3></div>
          <table>
            <thead><tr><th>Parking lot</th><th className="num">Parked</th><th className="num">Capacity</th><th></th></tr></thead>
            <tbody>
              {s.occupancy.map((o) => {
                const pct = Math.min(100, Math.round((o.parked / Math.max(1, o.capacity)) * 100));
                return (
                  <tr key={o.lotId}>
                    <td><b>{o.name}</b></td><td className="num">{o.parked}</td><td className="num">{o.capacity}</td>
                    <td><div className="meter"><i className={pct >= 100 ? 'full' : pct >= 80 ? 'hot' : ''} style={{ width: `${pct}%` }} /></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="card pad0 wrap">
          <div className="cardhead" style={{ padding: '18px 18px 0' }}><h3>Cash by attendant (today)</h3></div>
          <table>
            <thead><tr><th>Attendant</th><th className="num">Payments</th><th className="num">Cash</th></tr></thead>
            <tbody>
              {s.byAttendant.length ? s.byAttendant.map((a) => <tr key={a.name}><td><b>{a.name}</b></td><td className="num">{a.cars}</td><td className="num">{money(a.revenue)}</td></tr>)
                : <tr><td colSpan={3} className="muted">No payments yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Cash by day
interface CashDay {
  lotId: string; lotName: string; start: string; end: string; cash: number; payments: number;
  checkIns: number; left: number; manualEntries: number; backdated: number;
  byAttendant: { name: string; cars: number; revenue: number }[];
}
const pad2 = (n: number) => String(n).padStart(2, '0');
const toInput = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const fromInput = (v: string) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); }; // local midnight
const daysAgo = (n: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d; };

export function CashDaysPage() {
  const { user } = useAuth();
  const { data: lots } = useLots();
  const [lotId, setLotId] = useState('');
  const [from, setFrom] = useState(toInput(daysAgo(29)));
  const [to, setTo] = useState(toInput(new Date()));
  const [open, setOpen] = useState<CashDay | null>(null);
  const valid = !!from && !!to && fromInput(to) >= fromInput(from);
  const qs = new URLSearchParams({
    from: valid ? fromInput(from).toISOString() : '', to: valid ? fromInput(to).toISOString() : '', ...(lotId ? { lotId } : {}),
  }).toString();
  const { data, error } = usePoll(() => (valid ? api<{ total: number; days: CashDay[] }>(`/api/cash-days?${qs}`) : Promise.resolve(null)), 60_000, [qs, valid]);
  const preset = (a: number, b: number) => { setFrom(toInput(daysAgo(a))); setTo(toInput(daysAgo(b))); };
  const several = !lotId && (lots?.length ?? 0) > 1;
  const one = from === to;

  return (
    <>
      <PageHead title="Cash by day" sub={scopeText(user, lots, lotId)}>
        <LotSelect lots={lots} value={lotId} onChange={setLotId} />
      </PageHead>
      <p className="sub" style={{ margin: '-4px 0 16px' }}>
        A day is a session from 8 PM to 1 PM the next day, so it is listed under the date it started. Its cash is the money for the vehicles checked in during it.
      </p>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ marginBottom: 0 }}>
          <Field label="From"><input type="date" value={from} max={toInput(new Date())} onChange={(e) => { setFrom(e.target.value); if (e.target.value && (!to || to < e.target.value)) setTo(e.target.value); }} /></Field>
          <Field label="To"><input type="date" value={to} min={from} max={toInput(new Date())} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <div className="btnrow" style={{ marginTop: 12 }}>
          <button type="button" className="ghost small" onClick={() => preset(0, 0)}>Today</button>
          <button type="button" className="ghost small" onClick={() => preset(1, 1)}>Yesterday</button>
          <button type="button" className="ghost small" onClick={() => preset(6, 0)}>Last 7 days</button>
          <button type="button" className="ghost small" onClick={() => preset(29, 0)}>Last 30 days</button>
          <button type="button" className="ghost small" onClick={() => preset(89, 0)}>Last 90 days</button>
        </div>
      </div>
      <Err msg={!valid ? 'Choose a start date and an end date that is the same or later.' : error} />
      {data && (
        <>
          <div className="grid">
            <Stat icon="cash" label={one ? 'Cash for this date' : 'Cash for these dates'} value={money(data.total)} tone="accent" />
            <Stat icon="calendar" label="Days" value={data.days.length} />
            <Stat icon="check" label="Check-ins" value={data.days.reduce((t, d) => t + d.checkIns, 0)} />
          </div>
          <div className="card pad0 wrap">
            <table>
              <thead>
                <tr>
                  <th>Session (8 PM - 1 PM)</th>{several && <th>Parking lot</th>}
                  <th className="num">Check-ins</th><th className="num">Left</th><th className="num">Cash</th>
                </tr>
              </thead>
              <tbody>
                {data.days.length ? data.days.map((d) => (
                  <tr key={`${d.lotId}|${d.start}`} className="click" onClick={() => setOpen(d)}>
                    <td><b>{fmtDateTime(d.start)}</b><div className="muted">to {fmtDateTime(d.end)}</div></td>
                    {several && <td>{d.lotName}</td>}
                    <td className="num">{d.checkIns}</td><td className="num">{d.left}</td><td className="num"><b>{money(d.cash)}</b></td>
                  </tr>
                )) : <tr><td colSpan={several ? 5 : 4} className="muted">No day started on the chosen dates.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {open && (
        <Modal title={`Day of ${fmtDateTime(open.start)}`} onClose={() => setOpen(null)}>
          <p className="sub" style={{ marginTop: -8, marginBottom: 14 }}>{open.lotName} - {fmtDateTime(open.start)} to {fmtDateTime(open.end)}</p>
          <div className="grid">
            <Stat icon="cash" label="Cash" value={money(open.cash)} tone="accent" />
            <Stat icon="check" label="Check-ins" value={open.checkIns} />
            <Stat icon="logout" label="Left" value={open.left} />
            <Stat icon="edit" label="Manual entries" value={open.manualEntries} tone={open.manualEntries > 0 ? 'warn' : undefined} />
          </div>
          <div className="card pad0 wrap">
            <table>
              <thead><tr><th>Attendant</th><th className="num">Payments</th><th className="num">Cash</th></tr></thead>
              <tbody>
                {open.byAttendant.length ? open.byAttendant.map((a) => <tr key={a.name}><td><b>{a.name}</b></td><td className="num">{a.cars}</td><td className="num">{money(a.revenue)}</td></tr>)
                  : <tr><td colSpan={3} className="muted">No payments on this day.</td></tr>}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Vehicles
interface Detail extends Session { photo?: string | null }
interface Quote { amount: number; minutes: number; blocks: number; paidAmount: number; balance: number }

function VehicleModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { user } = useAuth();
  const { data: s, reload } = usePoll(() => api<Detail>(`/api/sessions/${id}`), 60_000, [id]);
  const { data: q, reload: reloadQ } = usePoll(() => api<Quote>(`/api/sessions/${id}/quote`), 30_000, [id]);
  const [err, setErr] = useState('');
  const [amount, setAmount] = useState('');
  const run = async (fn: () => Promise<unknown>, close = false) => {
    setErr('');
    try { await fn(); onChanged(); await reload(); await reloadQ(); if (close) onClose(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal onClose={onClose} title={s ? <span>{s.plate}</span> : 'Vehicle'}>
      {!s ? <div className="muted">Loading...</div> : (
        <>
          <div className="tags" style={{ marginBottom: 12 }}>
            <Tag tone="accent">{sizeLabel(s.size)}</Tag>
            <Tag>{s.status === 'parked' ? 'Parked' : 'Left'}</Tag>
            {s.monthly && <Tag tone="ok">Monthly</Tag>}
            {s.parkingType === 'day' && <Tag tone="accent">Day parking</Tag>}
            {s.plateSource === 'manual' && !s.backdated && <Tag tone="warn">Entered manually</Tag>}
            {s.backdated && <Tag tone="warn">Back-dated</Tag>}
          </div>
          {s.photo ? <img className="photo" src={s.photo.startsWith('data:') ? s.photo : `data:image/jpeg;base64,${s.photo}`} alt="Number plate" /> : null}
          <div className="lines">
            <div className="line"><span>Parking lot</span><b>{s.lotName}</b></div>
            <div className="line"><span>Checked in</span><b>{fmtDateTime(s.entryAt)}</b></div>
            {s.exitAt && <div className="line"><span>Left</span><b>{fmtDateTime(s.exitAt)}</b></div>}
            {q && s.status === 'parked' && <div className="line"><span>Parked for</span><b>{duration(q.minutes)}</b></div>}
            {upfrontDays(s) > 1 && <div className="line"><span>Paid upfront</span><b>{money(upfrontAmount(s))} for {upfrontDays(s)} days</b></div>}
            {s.status === 'parked' && billedUntil(s) !== null && <div className="line"><span>Billed until</span><b>{fmtDateTime(new Date(billedUntil(s)!).toISOString())}</b></div>}
            {s.ownerName ? <div className="line"><span>Owner</span><b>{s.ownerName}</b></div> : null}
            {s.ownerPhone ? <div className="line"><span>Phone</span><b>{s.ownerPhone}</b></div> : null}
            <div className="line"><span>Checked in by</span><b>{s.checkedInBy?.name ?? '-'}</b></div>
            {s.checkedOutBy && <div className="line"><span>Checked out by</span><b>{s.checkedOutBy.name}</b></div>}
            {q && (
              <>
                <hr />
                <div className="line"><span>{s.status === 'parked' ? 'Fee so far' : 'Fee'}</span><b>{money(q.amount)}</b></div>
                <div className="line"><span>Paid</span><b>{money(q.paidAmount)}</b></div>
                <div className="line"><span>Still owing</span><b className={q.balance > 0 ? 'danger' : 'ok'}>{money(q.balance)}</b></div>
              </>
            )}
          </div>
          <Err msg={err} />
          {q && q.balance > 0 && (
            <div className="row">
              <input type="number" min={1} placeholder={`Amount received (blank = ${q.balance.toLocaleString('en-US')})`} value={amount} onChange={(e) => setAmount(e.target.value)} />
              <button onClick={() => run(async () => { await api(`/api/sessions/${id}/pay`, { method: 'POST', body: JSON.stringify(amount ? { amount: Number(amount) } : {}) }); setAmount(''); })}>
                <Icon name="cash" size={16} />Receive payment
              </button>
            </div>
          )}
          <div className="btnrow">
            {s.status === 'parked' && billedUntil(s) !== null && Date.now() >= (billedUntil(s) as number) && (
              <button onClick={() => { if (confirm(`The billed day of ${s.plate} has ended. Bill another day (${money(FIXED_RATES[s.size] ?? FIXED_RATES.small)})?`)) run(() => api(`/api/sessions/${id}/bill-again`, { method: 'POST', body: '{}' })); }}>
                <Icon name="cash" size={16} />Bill another day
              </button>
            )}
            {s.status === 'parked' && (
              <button className="outline" onClick={() => { if (confirm(`Check out ${s.plate}? The vehicle is leaving.`)) run(() => api(`/api/sessions/${id}/check-out`, { method: 'POST', body: '{}' })); }}>
                <Icon name="logout" size={16} />Check out (vehicle leaves)
              </button>
            )}
            {isMain(user) && <button className="danger" onClick={() => { if (confirm(`Delete the record of ${s.plate}?`)) run(() => api(`/api/sessions/${id}`, { method: 'DELETE' }), true); }}>Delete</button>}
            <button className="ghost" onClick={onClose}>Close</button>
          </div>
        </>
      )}
    </Modal>
  );
}

/** datetime-local value for "now" (local time), used as the upper limit of the back-date picker. */
const localNow = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

/** An admin records a vehicle that was already parked before the app was used. Lot admins only see their own lots here. */
function BackdateModal({ lots, onClose, onDone }: { lots: Lot[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ lotId: lots[0]?.id ?? '', plate: '', entry: '', ownerName: '', ownerPhone: '', settled: true });
  const [size, setSize] = useState<Size>('small');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    const when = new Date(f.entry);
    if (!f.entry || Number.isNaN(when.getTime())) { setErr('Choose when the vehicle first entered the parking.'); return; }
    setBusy(true);
    try {
      await api('/api/sessions/backdate', { method: 'POST', body: JSON.stringify({
        lotId: f.lotId, plate: f.plate, size, entryAt: when.toISOString(),
        ownerName: f.ownerName.trim() || undefined, ownerPhone: f.ownerPhone.trim() || undefined, settled: f.settled }) });
      onDone(); onClose();
    } catch (x: any) { setErr(x.message); setBusy(false); }
  };
  const minDate = (() => { const d = new Date(); d.setDate(d.getDate() - 400); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); })();
  return (
    <Modal onClose={onClose} title="Back-date a vehicle">
      <p className="sub" style={{ marginTop: -8, marginBottom: 16 }}>
        Use this for a car or motorcycle that was already parked before the app was in use. It is counted in the demand figures from the date it first entered.
      </p>
      <form onSubmit={submit}>
        {lots.length > 1 && (
          <Field label="Parking lot">
            <select value={f.lotId} onChange={(e) => setF({ ...f, lotId: e.target.value })} required>
              {lots.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </Field>
        )}
        <VehiclePick value={size} onChange={setSize} />
        <Field label="Number plate"><input placeholder="e.g. UBA 123X" value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} required style={{ textTransform: 'uppercase', fontWeight: 800, letterSpacing: 1 }} /></Field>
        <Field label="First entered the parking" hint="Up to 400 days back."><input type="datetime-local" value={f.entry} min={minDate} max={localNow()} onChange={(e) => setF({ ...f, entry: e.target.value })} required /></Field>
        <div className="formgrid">
          <Field label="Owner name (optional)"><input placeholder="Owner name" value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} /></Field>
          <Field label="Owner phone (optional)"><input type="tel" placeholder="Owner phone" value={f.ownerPhone} onChange={(e) => setF({ ...f, ownerPhone: e.target.value })} /></Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={f.settled} onChange={(e) => setF({ ...f, settled: e.target.checked })} />
          <span>The time before today is already paid, so nothing is owing for it.</span>
        </label>
        <Err msg={err} />
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy}>{busy ? 'Saving...' : 'Back-date vehicle'}</button></div>
      </form>
    </Modal>
  );
}

type View = 'parked' | 'unpaid' | 'exited';

export function VehiclesPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<View>('parked');
  const [q, setQ] = useState('');
  const [lotId, setLotId] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [backdate, setBackdate] = useState(false);
  const { data: lots } = useLots();
  const extra = `${q ? `&q=${encodeURIComponent(q)}` : ''}${lotId ? `&lotId=${encodeURIComponent(lotId)}` : ''}`;
  const key = `${status}${extra}`;
  const { data, error, reload } = usePoll(async () => {
    if (status !== 'unpaid') return api<Session[]>(`/api/sessions?status=${status}${extra}`);
    // Not paid = vehicles that left owing money AND vehicles still parked that owe money (same as the app)
    const [left, parked] = await Promise.all([
      api<Session[]>(`/api/sessions?status=unpaid${extra}`),
      api<Session[]>(`/api/sessions?status=parked${extra}`),
    ]);
    const now = Date.now();
    return [...left, ...parked.filter((s) => balanceOf(s, now) > 0)].sort((a, b) => new Date(b.entryAt).getTime() - new Date(a.entryAt).getTime()); // newest debts on top
  }, 15_000, [key]);

  // how many times each vehicle (plate in a lot) is on the Not paid list
  const defaults = new Map<string, number>();
  if (status === 'unpaid') for (const s of data ?? []) defaults.set(`${s.lotId}|${s.plate}`, (defaults.get(`${s.lotId}|${s.plate}`) ?? 0) + 1);
  const now = Date.now();

  return (
    <>
      <PageHead title="Vehicles" sub={scopeText(user, lots, lotId)}>
        <button onClick={() => setBackdate(true)} disabled={!lots?.length}><Icon name="history" size={16} />Back-date a vehicle</button>
      </PageHead>
      <div className="row">
        <Segmented value={status} onChange={setStatus} options={[{ value: 'parked', label: 'Parked' }, { value: 'unpaid', label: 'Not paid' }, { value: 'exited', label: 'History' }]} />
        <LotSelect lots={lots} value={lotId} onChange={setLotId} />
        <div className="searchbox"><Icon name="search" size={16} /><input placeholder="Search plate" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      {status === 'exited' && <p className="sub" style={{ marginTop: -4 }}>Vehicles that left in the last 2 days. Search a plate to find older ones.</p>}
      <Err msg={error} />
      <div className="card pad0 wrap">
        <table>
          <thead><tr><th>Vehicle</th><th>Parking lot</th><th>Checked in</th><th>Left</th><th className="num">{status === 'unpaid' ? 'Owing' : 'Fee'}</th><th>Status</th></tr></thead>
          <tbody>
            {(data ?? []).flatMap((s, i, all) => {
              const times = defaults.get(`${s.lotId}|${s.plate}`) ?? 0;
              const owing = balanceOf(s, now);
              const out: JSX.Element[] = [];
              // Not paid: one block per day (session). Its vehicles come first, then that day's total; the grand total is at the end.
              const day = s.dayStart ?? s.entryAt;
              const nextDay = all[i + 1] ? (all[i + 1].dayStart ?? all[i + 1].entryAt) : null;
              out.push(
                <tr key={s.id} className="click" onClick={() => setOpen(s.id)}>
                  <td><div className="plate"><span className="vbadge"><VehicleIcon size={s.size} /></span>{s.plate}</div></td>
                  <td>{s.lotName}</td>
                  <td className="num l">{fmtDateTime(s.entryAt)}</td>
                  <td className="num l">{fmtDateTime(s.exitAt)}</td>
                  <td className="num">{status === 'unpaid' ? <b style={{ color: 'var(--danger)' }}>{money(owing)}</b> : (s.status === 'exited' ? money(s.amount) : '')}</td>
                  <td>
                    <div className="tags">
                      {s.unpaid || (s.status === 'parked' && owing > 0) ? <Tag tone="danger">Not paid</Tag> : <Tag>{s.status === 'parked' ? 'Parked' : 'Left'}</Tag>}
                      {status === 'unpaid' && times > 0 && <Tag tone="danger">Defaulted {times}×</Tag>}
                      {upfrontDays(s) > 1 && <Tag tone="ok">Paid {upfrontDays(s)} days upfront</Tag>}
                      {s.monthly && <Tag tone="ok">Monthly</Tag>}
                      {s.parkingType === 'day' && <Tag tone="accent">Day</Tag>}
                      {s.backdated ? <Tag tone="warn">Back-dated</Tag> : s.plateSource === 'manual' ? <Tag tone="warn">Manual</Tag> : null}
                    </div>
                  </td>
                </tr>,
              );
              if (status === 'unpaid' && sessionDayLabel(day) !== (nextDay ? sessionDayLabel(nextDay) : null)) {
                const same = all.filter((x) => sessionDayLabel(x.dayStart ?? x.entryAt) === sessionDayLabel(day));
                out.push(
                  <tr key={`day-${s.id}`} className="daytotal">
                    <td colSpan={4}><b>{sessionDayLabel(day)}</b> <span className="sub">{same.length} vehicle{same.length === 1 ? '' : 's'}, 8 PM to 1 PM</span></td>
                    <td className="num"><b style={{ color: 'var(--danger)' }}>{money(same.reduce((t, x) => t + balanceOf(x, now), 0))}</b></td>
                    <td><b>Day total</b></td>
                  </tr>,
                );
              }
              return out;
            })}
            {status === 'unpaid' && !!data?.length && (
              <tr className="grandtotal">
                <td colSpan={4}><b>Grand total</b> <span className="sub">all days, {data.length} vehicle{data.length === 1 ? '' : 's'}</span></td>
                <td className="num"><b style={{ color: 'var(--danger)' }}>{money(data.reduce((t, x) => t + balanceOf(x, now), 0))}</b></td>
                <td />
              </tr>
            )}
          </tbody>
        </table>
        {data && !data.length && <Empty text={status === 'unpaid' ? 'Everyone has paid.' : status === 'parked' ? 'No vehicles parked.' : 'Nothing here yet.'} />}
      </div>
      {open && <VehicleModal id={open} onClose={() => setOpen(null)} onChanged={reload} />}
      {backdate && lots && <BackdateModal lots={lots} onClose={() => setBackdate(false)} onDone={reload} />}
    </>
  );
}

// ---------------------------------------------------------------- Activity
const ACTIVITY_LABEL: Record<string, string> = { CHECK_IN: 'Check in', CHECK_OUT: 'Check out', PAYMENT: 'Payment', LOGIN: 'Sign in', ADMIN: 'Admin' };
const ACTIVITY_TONE: Record<string, 'accent' | 'ok' | 'warn' | 'neutral'> = { CHECK_IN: 'accent', PAYMENT: 'ok', ADMIN: 'warn', CHECK_OUT: 'neutral', LOGIN: 'neutral' };

export function ActivityPage() {
  const { user } = useAuth();
  const { data: lots } = useLots();
  const [lotId, setLotId] = useState('');
  const qs = new URLSearchParams({ limit: '100', ...(lotId ? { lotId } : {}) }).toString();
  const { data, error, reload } = usePoll(() => api<Activity[]>(`/api/activity?${qs}`), 8_000, [qs]);
  const [err, setErr] = useState('');
  const main = isMain(user);
  const remove = async (path: string) => { setErr(''); try { await api(path, { method: 'DELETE' }); reload(); } catch (x: any) { setErr(x.message); } };
  return (
    <>
      <PageHead title="Live activity" sub={isMain(user) ? `Everything happening in ${lotId ? scopeText(user, lots, lotId) : 'all parking lots'}` : `Everything happening in ${scopeText(user, lots, lotId)}`}>
        <LotSelect lots={lots} value={lotId} onChange={setLotId} />
        {main && <button className="danger" onClick={() => { if (confirm(`Delete ALL activity lines of ${lotId ? scopeText(user, lots, lotId) : 'all parking lots'}? Only the log is cleared; cash and vehicles are not changed.`)) remove(`/api/activity${lotId ? `?lotId=${encodeURIComponent(lotId)}` : ''}`); }}><Icon name="x" size={16} />Clear activity</button>}
      </PageHead>
      <Err msg={error || err} />
      <div className="card pad0 wrap">
        <table>
          <thead><tr><th>Time</th><th>Type</th><th>Parking lot</th><th>Event</th>{main && <th></th>}</tr></thead>
          <tbody>
            {(data ?? []).map((a) => (
              <tr key={a.id}>
                <td className="num l muted">{fmtDateTime(a.at)}</td>
                <td><Tag tone={a.flagged ? 'danger' : ACTIVITY_TONE[a.type] ?? 'neutral'}>{ACTIVITY_LABEL[a.type] ?? a.type}</Tag></td>
                <td>{a.lotName ?? '-'}</td>
                <td>{a.message}</td>
                {main && <td><button className="danger small" onClick={() => { if (a.type !== 'PAYMENT' || confirm('This also removes this payment from the vehicle and from the cash totals. Continue?')) remove(`/api/activity/${a.id}`); }}>Delete</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
        {data && !data.length && <Empty icon="activity" text="No activity yet." />}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Lots & rates
export function LotsPage() {
  const { user } = useAuth();
  const { data: lots, error, reload } = useLots();
  const [err, setErr] = useState('');
  const [f, setF] = useState({ name: '', address: '', capacity: '100' });
  const [edit, setEdit] = useState<Lot | null>(null);
  const main = isMain(user);

  const add = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    try {
      await api('/api/lots', { method: 'POST', body: JSON.stringify({ name: f.name, address: f.address, capacity: Number(f.capacity) }) });
      setF({ name: '', address: '', capacity: '100' }); reload();
    } catch (x: any) { setErr(x.message); }
  };
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!edit) return; setErr('');
    try {
      await api(`/api/lots/${edit.id}`, { method: 'PUT', body: JSON.stringify({
        name: edit.name, address: edit.address, capacity: Number(edit.capacity), active: edit.active, rates: edit.rates }) });
      setEdit(null); reload();
    } catch (x: any) { setErr(x.message); }
  };
  const del = async (l: Lot) => {
    if (!confirm(`Delete lot ${l.name}?`)) return;
    setErr('');
    try { await api(`/api/lots/${l.id}`, { method: 'DELETE' }); reload(); return; } catch (x: any) {
      // vehicles or attendants are still in the lot: the super admin may delete everything in it
      if (!confirm(`${x.message}\n\nDelete ${l.name} WITH EVERYTHING IN IT (vehicles, photos, payments, activity, monthly payers and attendants)? This cannot be undone.`)) return;
      const typed = prompt(`Type the lot name to confirm: ${l.name}`);
      if ((typed ?? '').trim() !== l.name) { setErr('The name did not match. Nothing was deleted.'); return; }
      try { await api(`/api/lots/${l.id}?force=true`, { method: 'DELETE' }); reload(); } catch (y: any) { setErr(y.message); }
    }
  };

  return (
    <>
      <PageHead title="Lots & rates" sub={main ? 'All parking lots' : 'Your parking lots'} />
      <Err msg={error || err} />
      <div className="notice">
        <Icon name="cash" size={18} />
        <div>
          Fixed tariff per day: <b>Motorcycle UGX 1,000</b> and <b>Car UGX 2,000</b>. A vehicle's day starts the moment it is checked in and lasts 18 hours;
          after 18 hours a new day starts for that vehicle and is charged again. After 30 days every day becomes 24 hours. There is no grace period. Day parking is UGX 1,000 flat and monthly cars pay UGX 2,000 per night.
        </div>
      </div>
      {main && (
        <form className="card" onSubmit={add}>
          <div className="cardhead"><h3>Add a parking lot</h3></div>
          <div className="row" style={{ marginBottom: 0 }}>
            <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} />
            <input placeholder="Address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
            <input type="number" placeholder="Capacity" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} required min={1} />
            <button><Icon name="plus" size={16} />Add</button>
          </div>
        </form>
      )}
      <div className="card pad0 wrap">
        <table>
          <thead><tr><th>Name</th><th>Address</th><th className="num">Capacity</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {(lots ?? []).map((l) => (
              <tr key={l.id}>
                <td><b>{l.name}</b></td><td className="muted">{l.address || '-'}</td><td className="num">{l.capacity}</td>
                <td>{l.active ? <Tag tone="ok">Active</Tag> : <Tag tone="danger">Inactive</Tag>}</td>
                <td><div className="btnrow">
                  <button className="ghost small" onClick={() => { setErr(''); setEdit(JSON.parse(JSON.stringify(l))); }}>Edit</button>
                  {main && <button className="danger small" onClick={() => del(l)}>Delete</button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {lots && !lots.length && <Empty icon="pin" text="No parking lots yet." />}
      </div>
      {edit && (
        <Modal title="Edit parking lot" onClose={() => setEdit(null)}>
          <form onSubmit={save}>
            <Field label="Name"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Name" required minLength={2} /></Field>
            <Field label="Address"><input value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} placeholder="Address" /></Field>
            <Field label="Capacity"><input type="number" value={edit.capacity} onChange={(e) => setEdit({ ...edit, capacity: Number(e.target.value) })} placeholder="Capacity" min={1} /></Field>
            <label className="check"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /><span>Active</span></label>
            <Err msg={err} />
            <div className="row end"><button type="button" className="ghost" onClick={() => setEdit(null)}>Cancel</button><button>Save</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Staff
interface User { uid: string; name: string; email: string; role: 'admin' | 'attendant'; lotId: string | null; active: boolean; lotIds?: string[] | null }
type NewRole = 'attendant' | 'lotadmin' | 'superadmin';

function LotChecks({ lots, value, onChange }: { lots: Lot[]; value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="lotchips">
      {lots.map((l) => (
        <label className="check" key={l.id}><input type="checkbox" checked={value.includes(l.id)} onChange={() => toggle(l.id)} /><span>{l.name}</span></label>
      ))}
    </div>
  );
}

export function UsersPage() {
  const { user: me } = useAuth();
  const { data: users, error, reload } = usePoll(() => api<User[]>('/api/users'), 30_000);
  const { data: lots } = useLots();
  const [err, setErr] = useState('');
  const [f, setF] = useState<{ name: string; email: string; password: string; role: NewRole; lotId: string; lotIds: string[] }>({ name: '', email: '', password: '', role: 'attendant', lotId: '', lotIds: [] });
  const [editLots, setEditLots] = useState<{ u: User; ids: string[] } | null>(null);
  const main = isMain(me);
  const lotName = (id?: string | null) => (lots ?? []).find((l) => l.id === id)?.name ?? '-';

  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (x: any) { setErr(x.message); } };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (f.role === 'lotadmin' && !f.lotIds.length) { setErr('Choose at least one parking lot for the lot admin.'); return; }
    if (f.role === 'superadmin' && !confirm('A super admin can see and manage EVERY parking lot. Create this super admin?')) return;
    run(async () => {
      await api('/api/users', { method: 'POST', body: JSON.stringify({
        name: f.name, email: f.email, password: f.password,
        role: f.role === 'attendant' ? 'attendant' : 'admin',
        lotId: f.role === 'attendant' ? f.lotId : null,
        lotIds: f.role === 'lotadmin' ? f.lotIds : null }) });
      setF({ name: '', email: '', password: '', role: 'attendant', lotId: '', lotIds: [] });
    });
  };
  const saveLots = async (e: FormEvent) => {
    e.preventDefault(); if (!editLots) return;
    if (!editLots.ids.length) { setErr('Choose at least one parking lot.'); return; }
    const t = editLots;
    await run(async () => { await api(`/api/users/${t.u.uid}`, { method: 'PATCH', body: JSON.stringify({ lotIds: t.ids }) }); setEditLots(null); });
  };
  const roleTag = (u: User) => (u.role === 'attendant' ? <Tag>Attendant</Tag> : <Tag tone={Array.isArray(u.lotIds) ? 'warn' : 'accent'}>{roleLabel(u)}</Tag>);

  return (
    <>
      <PageHead title="Staff" sub={main ? 'Create lot admins and attendants for your parking lots' : 'Attendants of your parking lots'} />
      <Err msg={error || err} />
      <form className="card" onSubmit={add}>
        <div className="cardhead"><h3>Add a staff account</h3></div>
        <div className="formgrid">
          <Field label="Full name"><input placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Field>
          <Field label="Email"><input type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
          <Field label="Password"><input type="text" placeholder="8+ characters" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={8} /></Field>
          {main && (
            <Field label="Role">
              <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as NewRole })}>
                <option value="attendant">Attendant</option>
                <option value="lotadmin">Lot admin</option>
                <option value="superadmin">Super admin</option>
              </select>
            </Field>
          )}
          {f.role === 'attendant' && (
            <Field label="Parking lot">
              <select value={f.lotId} onChange={(e) => setF({ ...f, lotId: e.target.value })} required>
                <option value="">Choose lot</option>{(lots ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </Field>
          )}
        </div>
        {f.role === 'lotadmin' && (
          <Field label="Parking lots this admin manages" hint="A lot admin only sees the vehicles, activity, staff and cash of these lots.">
            <LotChecks lots={lots ?? []} value={f.lotIds} onChange={(v) => setF({ ...f, lotIds: v })} />
          </Field>
        )}
        {f.role === 'superadmin' && <div className="notice"><Icon name="shield" size={18} /><div>A super admin sees every parking lot and all activity, and can create other accounts.</div></div>}
        <button><Icon name="plus" size={16} />Create account</button>
      </form>

      <div className="card pad0 wrap">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Parking lot</th><th></th></tr></thead>
          <tbody>
            {(users ?? []).map((u) => (
              <tr key={u.uid}>
                <td><b>{u.name}</b> {!u.active && <Tag tone="danger">Disabled</Tag>}</td>
                <td className="muted">{u.email}</td>
                <td>{roleTag(u)}</td>
                <td>{u.role === 'admin' ? (u.lotIds ? u.lotIds.map(lotName).join(', ') : 'All parking lots') : lotName(u.lotId)}</td>
                <td>
                  {u.uid !== me?.uid && (
                    <div className="btnrow">
                      <button className="ghost small" onClick={() => run(() => api(`/api/users/${u.uid}`, { method: 'PATCH', body: JSON.stringify({ active: !u.active }) }))}>{u.active ? 'Disable' : 'Enable'}</button>
                      <button className="ghost small" onClick={() => { const p = prompt('New password (8+ characters):'); if (p) run(() => api(`/api/users/${u.uid}`, { method: 'PATCH', body: JSON.stringify({ password: p }) })); }}>Reset password</button>
                      {main && u.role === 'admin' && Array.isArray(u.lotIds) && <button className="ghost small" onClick={() => setEditLots({ u, ids: u.lotIds ?? [] })}>Edit lots</button>}
                      {main && <button className="danger small" onClick={() => { if (confirm(`Delete ${u.name}?`)) run(() => api(`/api/users/${u.uid}`, { method: 'DELETE' })); }}>Delete</button>}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {users && !users.length && <Empty icon="users" text="No staff yet." />}
      </div>

      {editLots && (
        <Modal title={`Parking lots of ${editLots.u.name}`} onClose={() => setEditLots(null)}>
          <form onSubmit={saveLots}>
            <LotChecks lots={lots ?? []} value={editLots.ids} onChange={(ids) => setEditLots({ ...editLots, ids })} />
            <Err msg={err} />
            <div className="row end"><button type="button" className="ghost" onClick={() => setEditLots(null)}>Cancel</button><button>Save</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Monthly payers
interface MonthlyBillItem {
  id: string; lotId: string; lotName: string; plate: string; ownerName?: string | null; ownerPhone?: string | null; paidUntil?: string | null;
  computed: number; total: number; edited: boolean; note?: string | null; paid: boolean; paidAt?: string | null;
}
interface MonthlyBills { month: string; days: number; ratePerDay: number; computed: number; items: MonthlyBillItem[]; total: number; paidTotal: number }
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; };
const monthLabel = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleString('en-GB', { month: 'long', year: 'numeric' });

/** Monthly vehicles: billed UGX 2,000 for every day of the month; the total of any month can be edited. */
export function MonthlyPage() {
  const { data: lots } = useLots();
  const [lotId, setLotId] = useState('');
  const [month, setMonth] = useState(thisMonth());
  const { data, error, reload } = usePoll(
    () => api<MonthlyBills>(`/api/monthly/bills?month=${month}${lotId ? `&lotId=${encodeURIComponent(lotId)}` : ''}`), 30_000, [month, lotId]);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ lotId: '', plate: '', ownerName: '', ownerPhone: '', paidUntil: '' });
  const [edit, setEdit] = useState<MonthlyBillItem | null>(null);
  const [ef, setEf] = useState({ total: '', note: '', paid: false });
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); return true; } catch (x: any) { setErr(x.message); return false; } };
  const add = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api('/api/monthly', { method: 'POST', body: JSON.stringify({
        lotId: f.lotId, plate: f.plate, ownerName: f.ownerName || null, ownerPhone: f.ownerPhone || null,
        paidUntil: f.paidUntil ? new Date(`${f.paidUntil}T23:59:59`).toISOString() : null }) });
      setF({ lotId: f.lotId, plate: '', ownerName: '', ownerPhone: '', paidUntil: '' });
    });
  };
  const open = (m: MonthlyBillItem) => { setEdit(m); setEf({ total: String(m.total), note: m.note ?? '', paid: m.paid }); setErr(''); };
  const save = async (reset = false) => {
    if (!edit || !data) return;
    const n = Number(ef.total);
    if (!reset && (!Number.isFinite(n) || n < 0)) { setErr('Enter a total of 0 or more.'); return; }
    const total = reset || n === edit.computed ? null : Math.round(n);
    const ok = await run(() => api(`/api/monthly/${edit.id}/bill`, { method: 'POST', body: JSON.stringify({ month, total, note: ef.note.trim() || null, paid: ef.paid }) }));
    if (ok) setEdit(null);
  };
  const several = !lotId && (lots?.length ?? 0) > 1;
  return (
    <>
      <PageHead title="Monthly vehicles" sub={data ? `${monthLabel(month)}: ${data.days} days x UGX ${data.ratePerDay.toLocaleString('en-US')} = ${money(data.computed)} per vehicle` : 'Cars billed UGX 2,000 for every day of the month'}>
        <LotSelect lots={lots} value={lotId} onChange={setLotId} />
      </PageHead>
      <Err msg={error || err} />
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ marginBottom: 0 }}>
          <Field label="Month"><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
        </div>
        <p className="sub" style={{ margin: '10px 0 0' }}>
          Each vehicle is billed for every day of the month. If a car did not stay on some days, open it and edit the total. Visits of monthly vehicles are not charged per visit.
        </p>
      </div>
      {data && (
        <div className="grid">
          <Stat icon="cash" label={`Billed for ${monthLabel(month)}`} value={money(data.total)} tone="accent" />
          <Stat icon="check" label="Paid" value={money(data.paidTotal)} />
          <Stat icon="alert" label="Still to pay" value={money(data.total - data.paidTotal)} tone={data.total - data.paidTotal > 0 ? 'warn' : undefined} />
          <Stat icon="car" label="Vehicles" value={data.items.length} />
        </div>
      )}
      <div className="card pad0 wrap" style={{ marginBottom: 16 }}>
        <table>
          <thead>
            <tr>
              <th>Plate</th><th>Owner</th><th>Phone</th>{several && <th>Parking lot</th>}
              <th className="num">Total</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).map((m) => (
              <tr key={m.id}>
                <td><b>{m.plate}</b></td><td>{m.ownerName ?? ''}</td><td>{m.ownerPhone ?? ''}</td>{several && <td>{m.lotName}</td>}
                <td className="num">
                  <b>{money(m.total)}</b>
                  {m.edited && <div className="muted">edited (was {money(m.computed)})</div>}
                  {m.note && <div className="muted">{m.note}</div>}
                </td>
                <td>{m.paid ? <Tag tone="ok">Paid</Tag> : <Tag tone="warn">Not paid</Tag>}</td>
                <td>
                  <div className="btnrow" style={{ margin: 0 }}>
                    <button className="outline small" onClick={() => open(m)}>Edit bill</button>
                    <button className="danger small" onClick={() => { if (confirm(`Remove ${m.plate} from the monthly vehicles?`)) run(() => api(`/api/monthly/${m.id}`, { method: 'DELETE' })); }}>Remove</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !data.items.length && <Empty icon="calendar" text="No monthly vehicles yet." />}
      </div>
      <form className="card" onSubmit={add}>
        <div className="cardhead"><h3>Add or renew a monthly vehicle</h3></div>
        <div className="formgrid">
          <Field label="Parking lot">
            <select value={f.lotId} onChange={(e) => setF({ ...f, lotId: e.target.value })} required>
              <option value="">Choose lot</option>{(lots ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </Field>
          <Field label="Number plate"><input placeholder="Number plate" value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} required style={{ textTransform: 'uppercase', fontWeight: 800, letterSpacing: 1 }} /></Field>
          <Field label="Owner name (optional)"><input placeholder="Owner name" value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} /></Field>
          <Field label="Owner phone (optional)"><input type="tel" placeholder="Phone number" value={f.ownerPhone} onChange={(e) => setF({ ...f, ownerPhone: e.target.value })} /></Field>
          <Field label="Paid until"><input type="date" value={f.paidUntil} onChange={(e) => setF({ ...f, paidUntil: e.target.value })} /></Field>
        </div>
        <button>Save</button>
      </form>
      {edit && data && (
        <Modal title={`Bill for ${edit.plate}`} onClose={() => setEdit(null)}>
          <p className="sub" style={{ marginTop: -8, marginBottom: 14 }}>
            {monthLabel(month)}: {data.days} days x UGX {data.ratePerDay.toLocaleString('en-US')} = {money(edit.computed)}
          </p>
          <Err msg={err} />
          <Field label="Total for the month (UGX)">
            <input type="number" min={0} value={ef.total} onChange={(e) => setEf({ ...ef, total: e.target.value })} />
          </Field>
          <Field label="Reason for the change (optional)">
            <input placeholder="e.g. the car was away for 3 days" value={ef.note} onChange={(e) => setEf({ ...ef, note: e.target.value })} maxLength={200} />
          </Field>
          <label className="check" style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '8px 0 16px' }}>
            <input type="checkbox" checked={ef.paid} onChange={(e) => setEf({ ...ef, paid: e.target.checked })} style={{ width: 'auto' }} />
            This month has been paid
          </label>
          <div className="btnrow">
            <button onClick={() => save()}>Save</button>
            <button className="outline" onClick={() => save(true)}>Reset to {money(edit.computed)}</button>
            <button className="ghost" onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </Modal>
      )}
    </>
  );
}
