# MacroLog

Personal nutrition, workout, muscle recovery, and swim/run tracking application built for single-owner use. Combines a Next.js web app (backed by SQLite, Prisma ORM, and Gemini structured extraction) with a lightweight native SwiftUI HealthKit companion app (`ios/MacroLogSync`).

## Current Features

- **Apple Watch & Screenshot Workout Intake (`/workouts`):**
  - Direct HealthKit push sync from `ios/MacroLogSync` (`POST /api/workouts/import-health`) with per-lap swim stroke/stroke-count data, running splits, iOS Keychain webhook auth (`x-webhook-secret`), and server-side UUID idempotency (`WorkoutLog.externalId`).
  - Multi-screenshot intake via Gemini (`POST /api/workouts/parse-screenshot`) for Apple Fitness, Garmin, or Strava summaries.
  - Gym set attachment (`POST /api/workouts/[id]/sets`) via natural-language parsing or an 887-exercise catalog, resolved deterministically with exact/substring/token-overlap matching.
  - Swim lap stroke correction (`PATCH /api/workouts/[id]/laps`) for per-lap or bulk Watch stroke misclassifications.
- **Deterministic Muscle Recovery & Calendar (`/recovery`):**
  - Interactive front/back body map (`react-body-highlighter`) using exponential time-decay math (`τ = 24h`) across 12 muscle groups, sub-muscle heads (e.g., upper/mid/lower chest, front/lateral/rear delts), and multi-sport duration weights (soccer, swimming, tennis, running).
  - Monthly training & nutrition calendar with calorie/burn adherence and per-day backfilling.
- **Multi-Goal & Sport Coaches (`/training`):**
  - Concurrent active goals (`general`, `swimming`, `running`).
  - Long-term swim and run progression tracking (`WorkoutLap` / `WorkoutSplit`) aggregated deterministically in TypeScript/SQL, with bounded session summaries passed to Gemini (`POST /api/sports/grade`).
- **Log-Once Food Library & Tsom Mode (`/foods`, `/`):**
  - Plain-text meal parsing (`POST /api/foods/parse`) saves normalized `FoodItem` records once; repeat entries reuse the saved row with zero API calls (`POST /api/foods/log-saved`).
  - Global `tsomMode` toggle filters saved food items, daily recommendations (`POST /api/recommend`), and daily coach advice (`POST /api/coach`) strictly to Orthodox fasting / plant-based options (`isFasting = true`).
  - Daily targets auto-calibrate from baseline targets plus logged workout burn (`baseline + activeBurn`).
- **Owner-Locked Auth & Hosting:**
  - Google OAuth 2.0 gated by an `OWNER_EMAIL` allowlist (or optional `APP_ACCESS_PASSWORD`), HMAC-SHA256 `HttpOnly` session cookies (`proxy.ts`), and local PST/PDT date resolution (`app/lib/date.ts`).
  - Automated GitHub Actions build and Azure App Service deployment with persistent SQLite storage (`/home/data/macrolog.db`).

## Screenshots

### Dashboard
![Dashboard macro targets and meal suggestions](docs/screenshots/dashboard.png)

### Training Goals & Swim/Run Coaches
![Training goals and sport coaches](docs/screenshots/training-coaches.png)

### Muscle Recovery Map
![Interactive front/back muscle recovery diagram](docs/screenshots/recovery-map.png)

### Training & Nutrition Calendar
![Monthly training and nutrition calendar](docs/screenshots/calendar.png)

### Workouts & Swim Laps Editor
![Workouts log with per-lap swim stroke editor](docs/screenshots/workouts-swim-laps.png)

### Saved Foods & Tsom Mode
![Saved foods library and logged meals](docs/screenshots/foods.png)

## Stack

| Layer | Choice |
|---|---|
| Web / API | Next.js 16 (App Router), TypeScript, Tailwind CSS |
| Database | SQLite via Prisma ORM 7 (`@prisma/adapter-libsql`) |
| AI | `@google/genai` (`gemini-3.5-flash-lite` default, structured `responseSchema`) |
| iOS Sync | SwiftUI + `HealthKit` + Keychain (`ios/MacroLogSync`) |
| Hosting | Azure App Service (Linux Node 24 LTS) + Cloudflare DNS |

## Repository Structure

```text
app/                Next.js pages, UI components, API routes, and lib helpers
prisma/             Prisma schema, SQL migrations, and 887-exercise catalog seed
ios/MacroLogSync/   Xcode SwiftUI project for reading HealthKit and pushing workouts
scripts/            Azure startup script (prisma migrate deploy + next start)
docs/               System design, architecture notes, schema/API reference, iOS & deploy internals
```

## Local Development

```bash
npm install
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
npm run seed
npm run dev
```

Required environment variables (`.env.local`, never committed):

- `GEMINI_API_KEY` — Gemini API key for meal, screenshot, lift, and coach endpoints
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `OWNER_EMAIL` / `AUTH_SECRET` — owner Google Sign-In (optional locally; if unset, local auth stays open)
- `HEALTH_WEBHOOK_SECRET` — shared secret for `POST /api/workouts/import-health` (`x-webhook-secret`)
- `APP_TIMEZONE` — optional IANA timezone (defaults to `America/Los_Angeles`)

## Documentation

- [System Design](docs/SYSTEM_DESIGN.md)
- [Architecture Notes](docs/ARCHITECTURE_NOTES.md)
- [iOS HealthKit Security Model & Azure Deploy Internals](docs/IOS_HEALTHKIT_AND_DEPLOY_DEEP_DIVE.md)
- [Schema & API Reference](docs/01-schema-and-api.md)
- [iOS Companion App Setup](ios/MacroLogSync/README.md)
