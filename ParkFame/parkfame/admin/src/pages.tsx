import { FormEvent, useState } from 'react';
import { useAuth } from './auth';
import { Activity, Lot, Session, api, duration, fmtDateTime, money, usePoll } from './lib';

const Err = ({ msg }: { msg: string }) => (msg ? <div className="err">{msg}</div> : null);
const useLots = () => usePoll(() => api<Lot[]>('/api/lots'), 60_000);
const isMain = (u: { lotIds?: string[] | null } | null) => !!u && !Array.isArray(u.lotIds);

// ---------------------------------------------------------------- Dashboard
interface Stats {
  parkedNow: number; checkInsToday: number; checkOutsToday: number; manualEntriesToday: number;
  revenueToday: number; revenue7d: number;
  series: { date: string; revenue: number }[];
  byAttendant: { name: string; cars: number; revenue: number }[];
  occupancy: { lotId: string; name: string; capacity: number; parked: number }[];
}

export function DashboardPage() {
  const { data: s, error } = usePoll(() => api<Stats>('/api/stats'), 30_000);
  if (!s) return <><h1>Dashboard</h1><Err msg={error} /></>;
  const max = Math.max(1, ...s.series.map((d) => d.revenue));
  return (
    <>
      <h1>Dashboard</h1>
      <Err msg={error} />
      <div className="grid">
        <div className="stat"><span>Parked now</span><b>{s.parkedNow}</b></div>
        <div className="stat"><span>Check-ins today</span><b>{s.checkInsToday}</b></div>
        <div className="stat"><span>Check-outs today</span><b>{s.checkOutsToday}</b></div>
        <div className="stat"><span>Manual entries today</span><b>{s.manualEntriesToday}</b></div>
        <div className="stat"><span>Cash (current day)</span><b>{money(s.revenueToday)}</b></div>
        <div className="stat"><span>Cash (7 days)</span><b>{money(s.revenue7d)}</b></div>
      </div>
      <div className="card">
        <b>Cash per day (last 7 days)</b>
        <div className="bars" style={{ marginTop: 12 }}>
          {s.series.map((d) => (
            <div className="barcol" key={d.date} title={money(d.revenue)}>
              <div className="bar" style={{ height: `${(d.revenue / max) * 100}%` }} />
              {d.date.slice(5)}
            </div>
          ))}
        </div>
      </div>
      <div className="card wrap">
        <b>Occupancy</b>
        <table><thead><tr><th>Lot</th><th>Parked</th><th>Capacity</th></tr></thead>
          <tbody>{s.occupancy.map((o) => <tr key={o.lotId}><td>{o.name}</td><td>{o.parked}</td><td>{o.capacity}</td></tr>)}</tbody></table>
      </div>
      <div className="card wrap">
        <b>Cash by attendant (current day)</b>
        <table><thead><tr><th>Attendant</th><th>Payments</th><th>Cash</th></tr></thead>
          <tbody>{s.byAttendant.length ? s.byAttendant.map((a) => <tr key={a.name}><td>{a.name}</td><td>{a.cars}</td><td>{money(a.revenue)}</td></tr>)
            : <tr><td colSpan={3}>No payments yet.</td></tr>}</tbody></table>
      </div>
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
    <div className="modal" onClick={onClose}>
      <div className="box" onClick={(e) => e.stopPropagation()}>
        {!s ? 'Loading...' : (
          <>
            <h2 style={{ marginTop: 0 }}>{s.plate} <span className="tag">{s.status}</span>
              {s.monthly && <span className="tag green">MONTHLY</span>}{s.parkingType === 'day' && <span className="tag">DAY</span>}
              {s.plateSource === 'manual' && <span className="tag red">MANUAL</span>}</h2>
            {s.photo ? <img src={s.photo.startsWith('data:') ? s.photo : `data:image/jpeg;base64,${s.photo}`} alt="plate" /> : null}
            <p>
              Lot: {s.lotName} · Size: {s.size}<br />
              In: {fmtDateTime(s.entryAt)}{s.exitAt ? ` · Out: ${fmtDateTime(s.exitAt)}` : ''}<br />
              Checked in by: {s.checkedInBy?.name ?? '-'}{s.checkedOutBy ? ` · out by ${s.checkedOutBy.name}` : ''}<br />
              {s.ownerName ? <>Owner: {s.ownerName} {s.ownerPhone}<br /></> : null}
            </p>
            {q && (
              <p>
                <b>Time:</b> {duration(q.minutes)} · <b>Fee:</b> {money(q.amount)} · <b>Paid:</b> {money(q.paidAmount)} ·{' '}
                <b style={{ color: q.balance > 0 ? '#b42318' : '#146c2e' }}>Owing: {money(q.balance)}</b>
              </p>
            )}
            <Err msg={err} />
            {q && q.balance > 0 && (
              <div className="row">
                <input type="number" placeholder={`Amount (blank = ${q.balance})`} value={amount} onChange={(e) => setAmount(e.target.value)} />
                <button onClick={() => run(async () => { await api(`/api/sessions/${id}/pay`, { method: 'POST', body: JSON.stringify(amount ? { amount: Number(amount) } : {}) }); setAmount(''); })}>Record cash received</button>
              </div>
            )}
            <div className="row">
              {s.status === 'parked' && <button onClick={() => run(() => api(`/api/sessions/${id}/check-out`, { method: 'POST', body: '{}' }))}>Check out</button>}
              {isMain(user) && <button className="danger" onClick={() => { if (confirm(`Delete the record of ${s.plate}?`)) run(() => api(`/api/sessions/${id}`, { method: 'DELETE' }), true); }}>Delete</button>}
              <button className="ghost" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function VehiclesPage() {
  const [status, setStatus] = useState('parked');
  const [q, setQ] = useState('');
  const [lotId, setLotId] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const { data: lots } = useLots();
  const qs = new URLSearchParams({ status, ...(q ? { q } : {}), ...(lotId ? { lotId } : {}) }).toString();
  const { data, error, reload } = usePoll(() => api<Session[]>(`/api/sessions?${qs}`), 15_000, [qs]);
  return (
    <>
      <h1>Vehicles</h1>
      <div className="row">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="parked">Parked now</option><option value="exited">Left (last 2 days)</option><option value="unpaid">Not paid</option>
        </select>
        <select value={lotId} onChange={(e) => setLotId(e.target.value)}>
          <option value="">All lots</option>{(lots ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <input placeholder="Search plate" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Err msg={error} />
      <div className="card wrap">
        <table>
          <thead><tr><th>Plate</th><th>Lot</th><th>In</th><th>Out</th><th>Fee</th><th>Status</th></tr></thead>
          <tbody>
            {(data ?? []).map((s) => (
              <tr key={s.id} className="click" onClick={() => setOpen(s.id)}>
                <td><b>{s.plate}</b></td><td>{s.lotName}</td><td>{fmtDateTime(s.entryAt)}</td><td>{fmtDateTime(s.exitAt)}</td>
                <td>{s.status === 'exited' ? money(s.amount) : ''}</td>
                <td>{s.unpaid ? <span className="tag red">NOT PAID</span> : <span className="tag">{s.status}</span>}{s.monthly && <span className="tag green">MONTHLY</span>}</td>
              </tr>
            ))}
            {data && !data.length && <tr><td colSpan={6}>Nothing here.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <VehicleModal id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}

// ---------------------------------------------------------------- Activity
export function ActivityPage() {
  const { data, error } = usePoll(() => api<Activity[]>('/api/activity?limit=100'), 8_000);
  return (
    <>
      <h1>Live activity</h1>
      <Err msg={error} />
      <div className="card wrap">
        <table>
          <thead><tr><th>Time</th><th>Type</th><th>Event</th></tr></thead>
          <tbody>
            {(data ?? []).map((a) => (
              <tr key={a.id}><td>{fmtDateTime(a.at)}</td><td><span className={`tag ${(a as any).flagged ? 'red' : ''}`}>{a.type}</span></td><td>{a.message}</td></tr>
            ))}
          </tbody>
        </table>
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
    try { await api(`/api/lots/${l.id}`, { method: 'DELETE' }); reload(); } catch (x: any) { setErr(x.message); }
  };

  return (
    <>
      <h1>Lots &amp; rates</h1>
      <Err msg={error || err} />
      <div className="card">
        Fixed tariff: <b>bike UGX 1,000</b> and <b>car UGX 2,000</b> per block, day parking UGX 1,000 flat, monthly cars UGX 2,000 per night.
      </div>
      {main && (
        <form className="card" onSubmit={add}>
          <b>Add a parking lot</b>
          <div className="row" style={{ marginTop: 10 }}>
            <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} />
            <input placeholder="Address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
            <input type="number" placeholder="Capacity" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} required min={1} />
            <button>Add</button>
          </div>
        </form>
      )}
      <div className="card wrap">
        <table>
          <thead><tr><th>Name</th><th>Address</th><th>Capacity</th><th>Block</th><th>Grace</th><th></th></tr></thead>
          <tbody>
            {(lots ?? []).map((l) => (
              <tr key={l.id}>
                <td><b>{l.name}</b> {!l.active && <span className="tag red">inactive</span>}</td><td>{l.address}</td><td>{l.capacity}</td>
                <td>{l.rates.blockHours}h</td><td>{l.rates.graceMinutes} min</td>
                <td><button className="ghost" onClick={() => setEdit(JSON.parse(JSON.stringify(l)))}>Edit</button>{' '}
                  {main && <button className="danger" onClick={() => del(l)}>Delete</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <div className="modal" onClick={() => setEdit(null)}>
          <form className="box" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h2 style={{ marginTop: 0 }}>Edit lot</h2>
            <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Name" required />
            <input value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} placeholder="Address" />
            <input type="number" value={edit.capacity} onChange={(e) => setEdit({ ...edit, capacity: Number(e.target.value) })} placeholder="Capacity" min={1} />
            <label>Block (hours)</label>
            <input type="number" value={edit.rates.blockHours} min={1} max={168} onChange={(e) => setEdit({ ...edit, rates: { ...edit.rates, blockHours: Number(e.target.value) } })} />
            <label>Free grace (minutes)</label>
            <input type="number" value={edit.rates.graceMinutes} min={0} max={240} onChange={(e) => setEdit({ ...edit, rates: { ...edit.rates, graceMinutes: Number(e.target.value) } })} />
            <label><input type="checkbox" checked={edit.active} style={{ width: 'auto' }} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active</label>
            <Err msg={err} />
            <div className="row"><button>Save</button><button type="button" className="ghost" onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Staff
interface User { uid: string; name: string; email: string; role: 'admin' | 'attendant'; lotId: string | null; active: boolean; lotIds?: string[] | null }

export function UsersPage() {
  const { user: me } = useAuth();
  const { data: users, error, reload } = usePoll(() => api<User[]>('/api/users'), 30_000);
  const { data: lots } = useLots();
  const [err, setErr] = useState('');
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'attendant', lotId: '' });
  const main = isMain(me);
  const lotName = (id?: string | null) => (lots ?? []).find((l) => l.id === id)?.name ?? '-';

  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (x: any) { setErr(x.message); } };
  const add = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api('/api/users', { method: 'POST', body: JSON.stringify({
        name: f.name, email: f.email, password: f.password, role: f.role, lotId: f.role === 'attendant' ? f.lotId : null }) });
      setF({ name: '', email: '', password: '', role: 'attendant', lotId: '' });
    });
  };
  return (
    <>
      <h1>Staff</h1>
      <Err msg={error || err} />
      <form className="card" onSubmit={add}>
        <b>Add a staff account</b>
        <div className="row" style={{ marginTop: 10 }}>
          <input placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} />
          <input type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
          <input type="text" placeholder="Password (8+ chars)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={8} />
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            <option value="attendant">Attendant</option>{main && <option value="admin">Main admin</option>}
          </select>
          {f.role === 'attendant' && (
            <select value={f.lotId} onChange={(e) => setF({ ...f, lotId: e.target.value })} required>
              <option value="">Choose lot</option>{(lots ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          )}
          <button>Create</button>
        </div>
      </form>
      <div className="card wrap">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Lot</th><th></th></tr></thead>
          <tbody>
            {(users ?? []).map((u) => (
              <tr key={u.uid}>
                <td><b>{u.name}</b> {!u.active && <span className="tag red">disabled</span>}</td><td>{u.email}</td><td>{u.role}</td>
                <td>{u.role === 'admin' ? (u.lotIds ? u.lotIds.map(lotName).join(', ') : 'All lots') : lotName(u.lotId)}</td>
                <td>
                  {u.uid !== me?.uid && (
                    <>
                      <button className="ghost" onClick={() => run(() => api(`/api/users/${u.uid}`, { method: 'PATCH', body: JSON.stringify({ active: !u.active }) }))}>{u.active ? 'Disable' : 'Enable'}</button>{' '}
                      <button className="ghost" onClick={() => { const p = prompt('New password (8+ characters):'); if (p) run(() => api(`/api/users/${u.uid}`, { method: 'PATCH', body: JSON.stringify({ password: p }) })); }}>Reset password</button>{' '}
                      {main && <button className="danger" onClick={() => { if (confirm(`Delete ${u.name}?`)) run(() => api(`/api/users/${u.uid}`, { method: 'DELETE' })); }}>Delete</button>}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Monthly payers
interface Monthly { id: string; lotId: string; lotName: string; plate: string; ownerName?: string | null; paidUntil?: string | null }

export function MonthlyPage() {
  const { data: list, error, reload } = usePoll(() => api<Monthly[]>('/api/monthly'), 30_000);
  const { data: lots } = useLots();
  const [err, setErr] = useState('');
  const [f, setF] = useState({ lotId: '', plate: '', ownerName: '', paidUntil: '' });
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (x: any) { setErr(x.message); } };
  const add = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api('/api/monthly', { method: 'POST', body: JSON.stringify({
        lotId: f.lotId, plate: f.plate, ownerName: f.ownerName || null,
        paidUntil: f.paidUntil ? new Date(`${f.paidUntil}T23:59:59`).toISOString() : null }) });
      setF({ lotId: f.lotId, plate: '', ownerName: '', paidUntil: '' });
    });
  };
  return (
    <>
      <h1>Monthly payers</h1>
      <Err msg={error || err} />
      <form className="card" onSubmit={add}>
        <b>Add or renew a monthly payer</b>
        <div className="row" style={{ marginTop: 10 }}>
          <select value={f.lotId} onChange={(e) => setF({ ...f, lotId: e.target.value })} required>
            <option value="">Choose lot</option>{(lots ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <input placeholder="Plate" value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} required />
          <input placeholder="Owner name" value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} />
          <input type="date" title="Paid until" value={f.paidUntil} onChange={(e) => setF({ ...f, paidUntil: e.target.value })} />
          <button>Save</button>
        </div>
      </form>
      <div className="card wrap">
        <table>
          <thead><tr><th>Plate</th><th>Owner</th><th>Lot</th><th>Paid until</th><th></th></tr></thead>
          <tbody>
            {(list ?? []).map((m) => (
              <tr key={m.id}>
                <td><b>{m.plate}</b></td><td>{m.ownerName ?? ''}</td><td>{m.lotName}</td><td>{m.paidUntil ? fmtDateTime(m.paidUntil) : 'No end date'}</td>
                <td><button className="danger" onClick={() => { if (confirm(`Remove ${m.plate}?`)) run(() => api(`/api/monthly/${m.id}`, { method: 'DELETE' })); }}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
