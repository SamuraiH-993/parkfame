// Supabase Auth (sign-in). The data itself is accessed through db.ts (direct Postgres).
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { HttpError } from './lib/util';
import { row } from './db';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url) throw new Error('SUPABASE_URL env var is missing');
if (!serviceKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY env var is missing');

// This server only uses Supabase Auth, never Realtime. On Node 20 the Realtime part refuses to start without a WebSocket,
// so we hand it an empty placeholder (it is never used). This keeps the server working on any Node version.
class NoRealtime {}
export const sb = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
  realtime: { transport: NoRealtime as any },
});

/**
 * Checks a phone's / admin panel's access token with Supabase and returns the user id.
 * A valid answer is remembered for 60 seconds so a busy app does not call Supabase on every request.
 */
const seen = new Map<string, { uid: string; until: number }>();
export async function verifyToken(token: string): Promise<string> {
  const hit = seen.get(token);
  if (hit && hit.until > Date.now()) return hit.uid;
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) throw new Error(error?.message ?? 'Invalid token');
  if (seen.size > 500) seen.clear();
  seen.set(token, { uid: data.user.id, until: Date.now() + 60_000 });
  return data.user.id;
}

export async function createAuthUser(email: string, password: string, name: string): Promise<string> {
  const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) throw new HttpError(409, 'That email is already registered');
    throw new HttpError(400, error.message);
  }
  return data.user.id;
}

export async function updateAuthUser(uid: string, f: { disabled?: boolean; password?: string; name?: string }) {
  const attrs: Record<string, unknown> = {};
  if (f.password) attrs.password = f.password;
  if (f.disabled !== undefined) attrs.ban_duration = f.disabled ? '876000h' : 'none'; // banned = cannot sign in
  if (f.name) attrs.user_metadata = { name: f.name };
  const { error } = await sb.auth.admin.updateUserById(uid, attrs);
  if (error) throw new HttpError(400, error.message);
}

export async function deleteAuthUser(uid: string) {
  const { error } = await sb.auth.admin.deleteUser(uid);
  if (error && !/not.?found/i.test(error.message)) throw new HttpError(400, error.message);
}

/** Id of the sign-in account with this email, or null. (Reads Supabase's own auth.users table.) */
export async function findAuthUidByEmail(email: string): Promise<string | null> {
  const r = await row('select id from auth.users where lower(email) = lower($1)', [email]);
  return r ? String(r.id) : null;
}
