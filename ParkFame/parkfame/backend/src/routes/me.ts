import { Router } from 'express';
import { addActivity, asyncH } from '../lib/util';

const r = Router();
r.get('/', (req, res) => res.json(req.user));

// Called by the mobile app right after sign-in so the admin can see attendants coming online
r.post('/session-start', asyncH(async (req, res) => {
  const u = req.user!;
  await addActivity({ type: 'LOGIN', message: `${u.name} signed in to the mobile app`, userId: u.uid, userName: u.name, lotId: u.lotId ?? (Array.isArray(u.lotIds) && u.lotIds.length === 1 ? u.lotIds[0] : null) });
  res.json({ ok: true });
}));
export default r;
