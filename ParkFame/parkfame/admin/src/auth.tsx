import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { api } from './lib';

interface Profile { uid: string; name: string; email: string; role: 'admin' | 'attendant'; lotIds?: string[] | null }
interface Ctx {
  user: Profile | null; loading: boolean; error: string;
  login: (email: string, password: string) => Promise<void>; logout: () => Promise<void>;
}
const AuthCtx = createContext<Ctx>(null!);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const handle = async (signedIn: boolean) => {
      if (!signedIn) { setUser(null); setLoading(false); return; }
      try {
        const me = await api<Profile>('/api/me');
        if (me.role !== 'admin') { await supabase.auth.signOut(); setError('This panel is for administrators only.'); setUser(null); }
        else { setUser(me); setError(''); }
      } catch (e: any) { await supabase.auth.signOut(); setError(e.message); setUser(null); }
      finally { setLoading(false); }
    };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== 'INITIAL_SESSION' && event !== 'SIGNED_IN' && event !== 'SIGNED_OUT') return;
      // do not call Supabase from inside this callback directly (it can deadlock): hand the work to the next tick
      setTimeout(() => { handle(!!session); }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const login = async (email: string, password: string) => {
    setError('');
    const { error: e } = await supabase.auth.signInWithPassword({ email, password });
    if (e) { setError('Wrong email or password.'); throw new Error('login'); }
  };
  const logout = async () => { await supabase.auth.signOut(); };

  return <AuthCtx.Provider value={{ user, loading, error, login, logout }}>{children}</AuthCtx.Provider>;
}
