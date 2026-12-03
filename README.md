# FitSync Elite v2.3.0

Offline-first fitness + nutrition tracker. Installable on Android, iPhone and desktop (PWA).
Accounts, private-by-default data, and invite-only squads via Supabase.

## Files
| File | Purpose |
|---|---|
| `index.html` | The whole app |
| `config.js` | **Your Supabase URL + anon key go here** |
| `privacy.html` | Privacy policy template (host it; required for Health Connect / Play) |
| `android-app/` | Android app with automatic Health Connect step sync — see `android-app/README-ANDROID.md` |
| `setup.sql` | Run once in Supabase (tables, row-level security, squad functions) |
| `sw.js`, `manifest.webmanifest`, `icon-*.png` | Make it installable and offline-capable |

## Upgrading from 2.0.x
1. Re-run the latest `setup.sql` in the Supabase SQL Editor (it adds the nutrient columns; safe to re-run).
2. Replace all files on your host, then reload the app once (the service worker updates itself).
3. *(Optional)* add a free USDA key to `config.js` (`USDA_API_KEY`) for higher food-search limits — get one at fdc.nal.usda.gov/api-key-signup.

## Setup (about 10 minutes)
1. **Create a Supabase project** (free tier is fine).
2. **SQL Editor → paste `setup.sql` → Run.** Safe to re-run.
3. **Authentication → URL Configuration:** set *Site URL* to your hosted address and add it under *Redirect URLs* (add `http://localhost:8080` too if you test locally).
4. *(Optional)* **Authentication → Providers → Google:** add your Google OAuth client ID/secret, then set `ENABLE_GOOGLE: true` in `config.js`. Email magic-link sign-in works with no extra setup.
5. **Project Settings → API:** copy the *Project URL* and the **anon public** key into `config.js`.
   Never use the `service_role` key in this app.
6. **Host the folder over HTTPS** (Cloudflare Pages, Netlify, Vercel, GitHub Pages — drag-and-drop works). The service worker requires HTTPS (or `localhost`).
7. **Android:** open the site in Chrome → *Install FitSync as an app* (More tab) or ⋮ → *Install app*.
   **iPhone:** Safari → Share → *Add to Home Screen*.

Test locally: `python3 -m http.server 8080` in this folder, then open http://localhost:8080.

## New here? Open `START-HERE.html`
It walks you through everything from zero (accounts, database, hosting, building the Android app).

## What’s in 2.3
- **Android app reminders are real scheduled notifications** (ring even when the app is closed; smart skips kept).
- **Android app exports** (CSV, JSON backup) use the Android share sheet.
- **Updates install over the old app** (fixed sideload signing key + rising version codes).

## What’s in 2.2
- **Android app with automatic step sync** (Health Connect → Samsung Health, Google Fit, Fitbit, Garmin…). Steps refresh on open and every 15 min while open; manual +1k entries are kept on top; optional active-calorie import; pick a single data source if numbers double up.
- **Native sign-in return:** magic link and Google sign-in come back into the app via a deep link (add `com.fitsync.elite://auth` to Supabase redirect URLs).
- Build instructions, limitations and Play Store notes are in `android-app/README-ANDROID.md`.

## What’s in 2.1
- **Food search + barcode scan:** USDA FoodData Central and Open Food Facts (both free). Barcode camera scanning uses the browser’s `BarcodeDetector` (Chrome on Android); other browsers get manual digit entry.
- **Recent / Frequent foods, saved meals, portion adjuster, ✏️ edit logged portions.**
- **Nutrients:** sugar, sodium, iron, calcium, B12 with editable targets; today’s macro-split donut.
- **Exercise library (~90 moves), workout templates, repeat-last-workout.**
- **Progress photos** (before/after compare) and chest/hips/arm/thigh measurements with a trend chart for any metric.
- **Reminders:** water, meals, workouts with smart skips. A web app can’t ring while fully closed, so there’s also *Export to calendar* (.ics) for dependable alarms.
- **CSV export** (food, lifts, body) and a **shareable weekly summary**.

## Privacy model
- Every row is tied to its owner; row-level security means users can only read/write their own data.
- Goals, plans, body metrics and presets are **never** visible to anyone else.
- Squad members can see each other’s *workouts and calorie/protein totals for the last 7 days*, and each person can switch that off per squad.
- **Progress photos never leave the device** (IndexedDB) and are not included in backups or cloud sync.
- Food searches go directly from the browser to USDA / Open Food Facts; nothing from your account is sent with them.
- Squads are invite-only (10-character code); the squad owner can delete it.

## Optional next steps
- **Google Play listing:** use the Capacitor project in `android-app/` ($25 one-time Play developer fee; see its README for the Health Connect declaration).
- **Barcode scanning in the Android app** could use ML Kit (`@capacitor-mlkit/barcode-scanning`) for reliable camera scanning.
- **Account deletion / data export** for store compliance: add a Supabase Edge Function that deletes `auth.users` for the caller (all tables cascade).
- Bump `CACHE` in `sw.js` and `APP_VERSION`/`CHANGELOG` in `index.html` on each release.

## Changelog
**2.3.0** — Android app: scheduled notifications, share-sheet exports, update-safe signing, beginner guide.
**2.2.0** — Android app (Capacitor) with Health Connect step sync, optional active-calorie import, native sign-in deep link, privacy policy template.
**2.1.0** — food search, barcode scan, recent/frequent/saved meals, portion adjuster, micronutrients + macro donut, exercise library, workout templates, progress photos + measurements, reminders, CSV export, weekly summary.
**2.0.0** — accounts (magic link + Google), row-level security, invite-only squads with feed, PWA/offline shell, escaped rendering, soft-delete sync with durable outbox, real day streak, fixed muscle detection (lateral raises, abs), female BMR option, generic joint-friendly default plan, in-app help + changelog.
**1.0.0** — single-file local app with shared squad-code sync.
