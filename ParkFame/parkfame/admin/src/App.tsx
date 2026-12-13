import { FormEvent, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import { isMain, roleLabel } from './lib';
import { ActivityPage, CashDaysPage, DashboardPage, LotsPage, MonthlyPage, UsersPage, VehiclesPage } from './pages';
import { Icon, LogoMark, Splash, Tag, Wordmark } from './ui';

function Login() {
  const { login, error } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await login(email.trim(), password); } catch { /* message comes from auth */ }
    setBusy(false);
  };
  return (
    <div className="center">
      <div className="login">
        <div className="brand">
          <LogoMark size={84} />
          <Wordmark size={36} />
          <p>Smart parking, simplified</p>
        </div>
        <form onSubmit={submit}>
          <label className="field"><span>Email</span>
            <input type="email" placeholder="Email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field"><span>Password</span>
            <input type="password" placeholder="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <div className="err">{error}</div>}
          <button disabled={busy} style={{ width: '100%' }}>{busy ? 'Signing in...' : 'Sign in'}</button>
        </form>
        <div className="foot">Accounts are created by your administrator.</div>
      </div>
    </div>
  );
}

export default function App() {
  const { user, loading, logout } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Login />;
  const link = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');
  const main = isMain(user);
  return (
    <div className="layout">
      <aside className="side">
        <div className="brand"><LogoMark size={38} /><Wordmark size={22} /></div>
        <nav>
          <NavLink to="/" end className={link}><Icon name="dashboard" />Dashboard</NavLink>
          <NavLink to="/cash" className={link}><Icon name="cash" />Cash by day</NavLink>
          <NavLink to="/vehicles" className={link}><Icon name="car" />Vehicles</NavLink>
          <NavLink to="/monthly" className={link}><Icon name="calendar" />Monthly vehicles</NavLink>
          <NavLink to="/activity" className={link}><Icon name="activity" />Live activity</NavLink>
          <NavLink to="/lots" className={link}><Icon name="pin" />Lots &amp; rates</NavLink>
          <NavLink to="/users" className={link}><Icon name="users" />Staff</NavLink>
        </nav>
        <div className="who">
          <div className="name">{user.name}</div>
          <div className="mail">{user.email}</div>
          <div className="role"><Tag tone={main ? 'accent' : 'warn'}>{roleLabel(user)}</Tag></div>
          <button className="ghost small" onClick={() => logout()}><Icon name="logout" size={14} />Sign out</button>
        </div>
      </aside>
      <main className="main">
        <div className="mobilebar">
          <div className="brand"><LogoMark size={32} /><Wordmark size={20} /></div>
          <button className="ghost small" onClick={() => logout()}><Icon name="logout" size={14} />Sign out</button>
        </div>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/cash" element={<CashDaysPage />} />
          <Route path="/vehicles" element={<VehiclesPage />} />
          <Route path="/monthly" element={<MonthlyPage />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/lots" element={<LotsPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
