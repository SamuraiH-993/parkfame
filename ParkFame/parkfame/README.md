# ParkFame 🅿️ — Live deployment guide

**Stack:** Flutter app (attendants) · React admin panel · TypeScript API · **Supabase (sign-in + database)** · Render + GitHub.
Everything below is done in web dashboards. You never run the app on a development machine.

## How money and cars are protected
- The attendant photographs the plate. The scanner reads it and **locks** the plate field, so it cannot be changed. The server rejects any scanned plate that was altered.
- If the scanner cannot read the plate, the attendant must tap **"Scan failed – enter plate manually"**. That entry is saved as `MANUAL`, with what the scanner saw, and it is flagged on the admin panel.
- A photo of the car is required for every check-in, and the admin can open it.
- The fee is calculated by the server from the rates snapshot taken at check-in. The attendant only sees the amount and collects that exact cash. Nothing in the app lets them type or change an amount.
- Check-in, check-out and sign-in events appear live on the admin panel with the staff name.
- The dashboard shows **cash to hand over per attendant today**, plus a count of manual plate entries. Compare these with the cash handed in.
- Attendants cannot delete or edit records.

**Fee rule (cash, UGX):** a vehicle's day starts the moment it is checked in and lasts 18 hours; every started 18 hours is charged again. Motorcycle 1,000 and car 2,000 per day: 0–18h = 1 day, 18h–36h = 2 days, and so on. After 30 days the days become 24 hours. There is no grace period.

**Who sees what:** the **super admin** (the account that created the app) sees every parking lot and all activity. A **lot admin** is created by the super admin (Staff → Role → Lot admin) and only sees the vehicles, activity, staff and cash of the lots they were given. A lot admin can back-date vehicles (Vehicles → Back-date a vehicle) for their own lots.

## What is in the project
```
backend/   TypeScript API            -> Render Web Service
admin/     React admin panel         -> Render Static Site
mobile/    Flutter source (lib/)     -> built into an APK by GitHub Actions
supabase/schema.sql                  -> database tables (run once in Supabase)
render.yaml                          -> Render Blueprint (creates both services)
.github/workflows/main.yml           -> builds the Android APK in the cloud
```

---
## STEP 1 — Supabase (about 10 minutes)
1. Go to https://supabase.com → **New project**. Name it `parkfame`, set a strong **database password** (save it), choose the region nearest you (e.g. Frankfurt or London).
2. **SQL Editor → New query** → paste all of `supabase/schema.sql` → **Run**. Seven tables appear under **Table Editor**.
3. **Authentication → Sign In / Providers → Email**: keep Email enabled, **turn OFF "Confirm email"** and **turn OFF "Allow new users to sign up"** (staff are created by the admin only). Save.
4. Collect these (you need them in the next steps):
   - **Project URL** (`https://xxxx.supabase.co`) and the **anon / publishable key**: *Project Settings → API Keys*. The anon key is public and is used by the admin panel and the app.
   - **service_role / secret key**: same page. **SECRET**: only for the API on Render. Never put it in the app, the admin panel or GitHub.
   - **Database connection string**: click **Connect** → **Transaction pooler** → copy the URI and replace `[YOUR-PASSWORD]` with your database password. Use the pooler (not "Direct connection"): Render's free plan has no IPv6.

## STEP 2 — Put the code on GitHub
Create a **private** repo and upload the **contents** of this folder so the repo root contains `backend`, `admin`, `mobile`, `supabase`, `render.yaml` and `.github`.

## STEP 3 — Deploy backend + admin on Render
1. https://dashboard.render.com → **New → Blueprint** → connect GitHub → choose the repo. Render proposes `parkfame-api` and `parkfame-admin`.
2. Fill the variables:

| Service | Variable | Value |
|---|---|---|
| parkfame-api | `DATABASE_URL` | Transaction pooler string from Step 1.4 |
| parkfame-api | `SUPABASE_URL` | Project URL |
| parkfame-api | `SUPABASE_SERVICE_ROLE_KEY` | the secret / service_role key |
| parkfame-api | `CORS_ORIGIN` | `*` for now (set to the admin URL later) |
| parkfame-api | `BOOTSTRAP_ADMIN_EMAIL` | your admin email |
| parkfame-api | `BOOTSTRAP_ADMIN_PASSWORD` | a strong password (8+ characters) |
| parkfame-admin | `VITE_API_URL` | `https://parkfame-api.onrender.com` (your real API URL, no trailing slash) |
| parkfame-admin | `VITE_SUPABASE_URL` | Project URL |
| parkfame-admin | `VITE_SUPABASE_ANON_KEY` | the anon / publishable key |

3. **Apply**, wait for both to show **Live**. Open the API URL: `{"name":"ParkFame API","status":"ok"}`. Open `/health`: it must say `ok` (that proves the database works). On first start the API creates your admin account and a starter lot "Main Parking".
4. **Right away, delete `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`** from the API's Environment tab.
5. Change `CORS_ORIGIN` to your admin URL exactly (e.g. `https://parkfame-admin.onrender.com`, no trailing slash).
6. Open the admin URL and sign in.

## STEP 4 — Configure the parking lot (admin panel)
1. **Lots & Rates:**
   - Set the lot name, address and capacity. The tariff is fixed (motorcycle 1,000 / car 2,000 per 18-hour day, no grace period). Click **Save**.
2. **Attendants → Add attendant:** enter name, email, a temporary password (8+ characters) and the lot. Give the credentials to the attendant.

## STEP 5 — Build the Android app in the cloud
1. GitHub repo → **Settings → Secrets and variables → Actions → New repository secret.** Add three:

| Secret | Value |
|---|---|
| `API_URL` | your Render API URL |
| `SB_URL` | Supabase Project URL |
| `SB_ANON_KEY` | the anon / publishable key |

2. **Actions** tab → **Build ParkFame Android APK** → **Run workflow** (5–10 minutes).
3. Download the **parkfame-apk** artifact, unzip, send `app-release.apk` to the attendants' phones and install (allow "Install unknown apps").
   Every push that changes `mobile/` rebuilds it. Android only.

## STEP 6 — Test it live (10-minute checklist)
1. Sign in to the app with the attendant account. The admin **Live Activity** page should show "signed in".
2. **Log car in:** photograph a real plate. The plate fills in and is locked. Choose a size and log the car in.
   - Admin → **Vehicles → Parked now:** the car shows with its photo and fee so far.
3. Test a failed scan: photograph something with no plate. The app offers **Scan failed – enter plate manually**. After you use it, the admin shows a **MANUAL** badge and a "Manual plate entries today" count.
4. Open the parked car in the app → **Collect … & check out.** The amount shown matches the rate card.
   - Admin → **Dashboard:** cash collected today and the per-attendant total are updated.
5. Check in a vehicle and open it in the admin **Vehicles** page: the fee is one day (18 hours) from the moment of check-in, and a second day is only charged after 18 hours (24-hour days after 30 days).

## Troubleshooting
| Symptom | Fix |
|---|---|
| API crashes on start | A variable is missing: check `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` in the Render logs. |
| `/health` says "database unreachable" | Wrong `DATABASE_URL`. Use the **Transaction pooler** string with your real password (special characters in the password must be URL-encoded). |
| "Account is not registered in ParkFame" | The user must exist under Attendants (or be the bootstrap admin). |
| Admin shows a CORS error | `CORS_ORIGIN` must exactly equal the admin URL, no trailing slash. |
| Admin: blank page / "Wrong email or password" for a correct login | Check `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then redeploy the admin (Clear build cache). |
| App says wrong email or password | The three build secrets `API_URL`, `SB_URL`, `SB_ANON_KEY` must be set; re-run the workflow. |
| First request takes about 50 seconds | Render's free plan sleeps when idle. The GitHub keep-alive helps; use **Starter** for real operations. |
| Supabase project paused | Free projects pause after 7 days without activity. Click **Restore** in Supabase. The keep-alive (which now touches the database) prevents it. |
| Database full (500 MB) | Car photos are the big part. Delete old photos (see below), compress photos, or upgrade to Supabase Pro. |

## Operating rules that keep the money safe
- Compare each attendant's **cash to hand over** (Dashboard) with the cash they hand in at the end of every shift.
- Compare **Parked now** with the cars physically in the lot. A car in the lot but not in the app is the one unregistered car.
- Review **Manual plate entries** regularly. A rising count for one attendant is a warning sign.
- Disable an attendant's account immediately when they leave (Attendants → Disable).

## Database care
- Free Supabase has **no automatic downloadable backups**. Weekly: `pg_dump "<DATABASE_URL>" > parkfame.sql`, or export tables from the Table Editor.
- Photos are in `session_photos` (about 900 KB each at most). To free space: `delete from session_photos where session_id in (select id from sessions where exit_at < now() - interval '60 days');`
- Row Level Security is on with no policies, so the public Supabase API cannot read your tables; only your API (database password) can.

## API summary
All calls need a Supabase access token (`Authorization: Bearer <token>`). `GET /api/me`, `POST /api/me/session-start`, `GET /api/lots`, `POST|PUT /api/lots` (admin), `GET|POST|PATCH /api/users` (admin), `GET /api/sessions`, `POST /api/sessions/check-in`, `GET /api/sessions/:id`, `GET /api/sessions/:id/quote`, `POST /api/sessions/:id/check-out`, `POST /api/sessions/:id/pay`, `GET /api/stats` (admin), `GET /api/activity` (admin).
