import { FormEvent, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import { ActivityPage, DashboardPage, LotsPage, MonthlyPage, UsersPage, VehiclesPage } from './pages';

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
      <form className="card login" onSubmit={submit}>
        <h1>ParkFame Admin</h1>
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <div className="err">{error}</div>}
        <button disabled={busy} style={{ width: '100%' }}>{busy ? 'Signing in...' : 'Sign in'}</button>
      </form>
    </div>
  );
}

export default function App() {
  const { user, loading, logout } = useAuth();
  if (loading) return <div className="center">Loading...</div>;
  if (!user) return <Login />;
  const link = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');
  return (
    <div className="layout">
      <nav className="side">
        <h2>ParkFame</h2>
        <NavLink to="/" end className={link}>Dashboard</NavLink>
        <NavLink to="/vehicles" className={link}>Vehicles</NavLink>
        <NavLink to="/monthly" className={link}>Monthly payers</NavLink>
        <NavLink to="/activity" className={link}>Live activity</NavLink>
        <NavLink to="/lots" className={link}>Lots &amp; rates</NavLink>
        <NavLink to="/users" className={link}>Staff</NavLink>
        <div className="who">{user.name}<br />{user.email}<br /><a href="#" onClick={(e) => { e.preventDefault(); logout(); }}>Sign out</a></div>
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<DashboardPage />} />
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
