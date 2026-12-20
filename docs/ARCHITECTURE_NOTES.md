# MacroLog — Architecture Notes

Technical notes summarizing the design constraints and trade-offs used in MacroLog.

---

## 1. Browser Sandbox vs. Native HealthKit Access

- **Browser sandbox:** Safari and Chrome restrict client JavaScript to standardized Web APIs and expose no Web API for Apple HealthKit.
- **OS enforcement:** On iOS, `HealthKit` is an on-device store gated by:
  1. Code-signed capability entitlement (`com.apple.developer.healthkit` in `MacroLogSync.entitlements`).
  2. Declared `Info.plist` usage string (`NSHealthShareUsageDescription`).
  3. Runtime per-type user authorization (`HKHealthStore.requestAuthorization`).
- **Pattern:** Hardware/OS-gated telemetry is read by a lightweight native producer (`ios/MacroLogSync`) and posted to the Next.js backend.

---

## 2. Push vs. Pull Ingestion

- **No cloud pull API:** Apple Health iCloud backups are end-to-end encrypted; Apple exposes no server-side Health REST API comparable to Strava or Garmin OAuth.
- **Push webhook:** `MacroLogSync` queries requested `HKWorkout` intervals locally on-device and posts compact JSON payloads directly to `POST /api/workouts/import-health`.

---

## 3. Dual Auth Planes & Constant-Time Secret Verification

MacroLog separates browser authentication from native ingestion authentication:

1. **Web Client — Google OAuth 2.0 + `HttpOnly` Session Cookie:**
   - Uses a random `HttpOnly` CSRF `state` cookie, server-side authorization code exchange, `email_verified` and `OWNER_EMAIL` allowlist enforcement, and an HMAC-SHA256 signed `HttpOnly` cookie (`macrolog_session`).
2. **Native Client (`MacroLogSync`) — Header Secret (`x-webhook-secret`):**
   - Stores the shared secret in iOS Keychain and transmits it via the `x-webhook-secret` HTTP header (never in URL query parameters).
   - Both `proxy.ts` and `app/api/workouts/import-health/route.ts` verify the header against `HEALTH_WEBHOOK_SECRET` using `crypto.timingSafeEqual` for defense in depth and timing side-channel resistance.

---

## 4. Two-Layer Idempotency

- **Client-side filtering:** `MacroLogSync` caches synced `HKWorkout.uuid` values in `syncedIds` so **Sync New** avoids re-uploading known workouts.
- **Server-side enforcement:** `WorkoutLog.externalId` carries a database `UNIQUE` index. `POST /api/workouts/import-health` deduplicates against `externalId` (with fallback matching on `source`, `date`, `workoutType`, `durationMinutes`, `activeCalories`) so retries produce zero duplicate rows and return `skippedCount`.

---

## 5. Deterministic Core + Bounded AI Prompts

- **Deterministic computation (SQL / TypeScript):**
  - Muscle recovery percentages via exponential time decay over logged sets and sport durations.
  - Daily calorie adjustment (`baseline + activeBurn`).
  - Long-horizon swimming and running trends (`WorkoutLap` pace/100m, stroke counts, `WorkoutSplit` pace/km).
  - Repeat food logging (`POST /api/foods/log-saved`).
- **Bounded Gemini payloads:** Historical multi-month trends are aggregated deterministically in SQL/TypeScript; Gemini receives only the aggregated trend summary plus the latest 3–5 sessions, with structured JSON enforced via `responseSchema`.

---

## 6. Reverse-Proxy Origin Resolution

Reverse proxies such as Azure App Service terminate TLS at the edge and forward plain HTTP internally. `getPublicOrigin(req)` in `app/lib/auth.ts` reads `x-forwarded-host` and `x-forwarded-proto` (or `APP_URL`) so OAuth `redirect_uri` values resolve to the public origin (`https://macrolog.dev`).

---

## 7. SQLite Persistence & Concurrency on Azure App Service

- **Storage separation:** `/home/site/wwwroot` is replaced on deploy; `/home/data/macrolog.db` persists across deploys when `WEBSITES_ENABLE_APP_SERVICE_STORAGE=true`.
- **SQLite pragmas:** Runtime connections enable `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000`, and `PRAGMA foreign_keys = ON`.
- **Multi-tenant path:** All database access goes through Prisma ORM, isolating any future migration to hosted PostgreSQL with user-scoped keys to the data layer.

---

## 8. Decoupled Release Lifecycles

| Component | Deployment Mechanism | Trigger Cadence |
|---|---|---|
| **Web App, API & Schema (`app/`, `prisma/`)** | GitHub Actions on merge to `main` → `deploy.zip` → Azure deploy → `prisma migrate deploy` | Every merge to `main` |
| **iOS Sync Client (`ios/MacroLogSync/`)** | Local Xcode build (`Cmd + R`) or `bash scripts/renew-ios-sync.sh` | Swift code changes or 7-day Personal Team cert renewal |

Because the iOS client targets the versioned JSON contract on `POST /api/workouts/import-health`, web UI, recovery calculations, schema migrations, and AI model updates ship independently of native builds.
