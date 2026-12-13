import 'dotenv/config';
import { migrate } from './lib/migrate';
import compression from 'compression';
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import './supabase';
import { pool } from './db';
import { requireAuth } from './middleware';
import adminRoutes from './routes/admin';
import meRoutes from './routes/me';
import monthlyRoutes from './routes/monthly';
import sessionRoutes from './routes/sessions';
import { HttpError } from './lib/util';
import { bootstrapFromEnv } from './bootstrap';

const app = express();
const origins = (process.env.CORS_ORIGIN ?? '*').split(',').map((s) => s.trim());

app.use(helmet());
app.use(compression()); // gzip: the lists are ~10x smaller, which matters a lot on slow mobile data
app.use(cors({ origin: origins.includes('*') ? true : origins }));
app.use(express.json({ limit: '2mb' }));

app.get('/', (_req, res) => res.json({ name: 'ParkFame API', status: 'ok' }));
// The GitHub keep-alive pings this every 10 minutes. Touching the database here also stops Supabase's free plan
// from pausing the project after a week without activity.
app.get('/health', async (_req, res) => {
  try { await pool.query('select 1'); res.send('ok'); }
  catch (e) { console.error('Health check: database unreachable:', (e as Error).message); res.status(503).send('database unreachable'); }
});

app.use('/api/me', requireAuth, meRoutes);
app.use('/api/sessions', requireAuth, sessionRoutes);
app.use('/api/monthly', requireAuth, monthlyRoutes);
app.use('/api', requireAuth, adminRoutes);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
});

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => {
  console.log(`ParkFame API listening on :${port}`);
  migrate().catch((e) => console.error('Database update failed (run: alter table sessions add column if not exists billed_days integer):', e.message));
  bootstrapFromEnv().catch((e) => console.error('Bootstrap failed:', e.message));
});
