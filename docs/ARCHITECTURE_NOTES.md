# MacroLog — Engineering & System Design Notes

Reference notes covering the core system design patterns used in MacroLog and why each architectural choice was made.

---

## 1. Browser Sandbox vs. Native OS Capabilities (Why HealthKit Requires Swift)

- **Why a website cannot read Apple Health:** Web browsers (Safari, Chrome) isolate JavaScript inside a strict sandbox. Web pages can only access standardized Web APIs (camera, geolocation, file upload). Apple intentionally provides **no Web API** for HealthKit.
- **OS-level enforcement:** On iOS, `HealthKit` is an encrypted on-device store protected by:
  1. A signed binary entitlement (`com.apple.developer.healthkit` in `MacroLogSync.entitlements`).
  2. A mandatory `Info.plist` usage prompt (`NSHealthShareUsageDescription`).
  3. Per-category user consent (`HKHealthStore.requestAuthorization`).
- **Takeaway:** When a feature depends on OS-sandboxed hardware/data (HealthKit, Bluetooth background peripherals, NFC), you pair a lightweight native client (**producer**) with your web API (**consumer**).

---

## 2. Push vs. Pull Ingestion (Why Apple Has No Cloud Health API)

- **Why Azure cannot "pull" from Apple:** In many integrations (e.g. Strava or GitHub OAuth), a backend server pulls data from the provider's cloud REST API. Apple deliberately avoids exposing an iCloud Health REST API:
  - Health data is treated as sensitive medical/biometric telemetry.
  - Apple end-to-end encrypts Health data in iCloud backups so even Apple's own servers cannot decrypt or serve arbitrary queries against `HKWorkout` records.
  - Keeping HealthKit strictly local prevents an OAuth token leak from exposing years of biometric history in the cloud.
- **Solution (Push Webhook):** The data lives on the user's phone, so the phone app (`MacroLogSync`) reads the requested range locally and **pushes** a compact JSON payload via HTTPS `POST /api/workouts/import-health` directly to your server — no third-party fitness cloud in between.

---

## 3. Dual Auth Planes & Constant-Time Secret Verification

MacroLog serves two different types of clients and authenticates each appropriately:

1. **Human Users (Web Browser) — Google OAuth 2.0 + `HttpOnly` Session Cookie:**
   - Redirects to Google with a random CSRF `state` cookie, exchanges the one-time authorization `code` server-side, verifies `email_verified` and `OWNER_EMAIL`, and sets an HMAC-SHA256 signed `HttpOnly` cookie (`macrolog_session`).
   - Browser JavaScript cannot read `HttpOnly` cookies, mitigating XSS session theft.
2. **Machine / Mobile Client (`MacroLogSync`) — Shared Secret Header (`x-webhook-secret`):**
   - A native Swift `URLSession` request does not carry a Safari browser cookie.
   - Instead, you store the shared secret in **iOS Keychain** on the client and set `HEALTH_WEBHOOK_SECRET` in Azure App Settings (or `.env.local` locally) on the server.
   - `MacroLogSync` sends `x-webhook-secret: <secret>` in an HTTPS header (never in URL query params, which get logged by proxies and web servers).
   - On the server, `proxy.ts` AND `/api/workouts/import-health` both call `verifyWebhookSecret()`, which uses `crypto.timingSafeEqual` so attackers cannot infer matching characters via microsecond response-time side channels.
   - **Defense in Depth:** Checking auth both at the edge middleware (`proxy.ts`) and inside the route handler ensures misconfigured routing rules cannot accidentally expose an endpoint.

---

## 4. Two-Layer Idempotency (Never Trust Client State Alone)

In distributed systems, network requests fail, time out, and retry — and mobile clients can be reinstalled or have local storage cleared.

- **Client-side optimization:** `MacroLogSync` caches uploaded `HKWorkout.uuid`s in `syncedIds` so **Sync New** skips already-uploaded workouts and saves bandwidth.
- **Server-side guarantee:** `WorkoutLog.externalId` has a database `UNIQUE` constraint. Before inserting in `POST /api/workouts/import-health`, the server checks `externalId` (and falls back to checking `(source, date, workoutType, durationMinutes, activeCalories)`).
- **Result:** Sending the same workout 10 times behaves **idempotently** — 1 row stored, `0` duplicates, and `skippedCount` returned cleanly (`200 OK`).

---

## 5. Deterministic Core + Bounded AI Payload

LLMs are slow, expensive, non-deterministic, and terrible at exact arithmetic. MacroLog separates deterministic compute from AI reasoning:

- **Deterministic in Code / SQL (Zero AI):**
  - Muscle recovery percentages (exponential time decay over logged sets & sport durations).
  - Daily calorie scaling (`baseline + activeBurn`).
  - Multi-month swimming & running trends (`WorkoutLap` pace/100m, stroke counts, `WorkoutSplit` pace/km across all historical sessions).
  - Repeat food logging (`POST /api/foods/log-saved`).
- **Bounded AI Prompts:** Instead of stuffing 200 raw workout logs into Gemini, the server computes lifetime/30d/90d summary metrics in SQL/TypeScript and sends Gemini **only the compact trend summary + the last 3–5 sessions**, keeping latency low, costs predictable, and outputs structured via `responseSchema`.

---

## 6. Reverse-Proxy Origin Resolution (`x-forwarded-proto` / `x-forwarded-host`)

Cloud hosts like Azure App Service terminate HTTPS at an edge load balancer and forward plain HTTP internally to Node (`localhost:8080`).
- If Next.js built OAuth `redirect_uri` blindly from `req.url`, it would see `http://localhost:8080` and break Google OAuth in production.
- `getPublicOrigin(req)` in `app/lib/auth.ts` inspects `x-forwarded-host` and `x-forwarded-proto` (or an explicit `APP_URL` override) so `redirect_uri` resolves accurately behind localhost, Azure default domains, or custom domains (`https://macrolog.dev`).

---

## 7. SQLite Persistence & Concurrency in Containerized Hosting

- **Ephemeral vs. Persistent Disk:** Azure App Service container filesystems wipe on redeploy/restart (`wwwroot`), while `/home` persists across deploys when `WEBSITES_ENABLE_APP_SERVICE_STORAGE=true`. Putting `DATABASE_PATH=/home/data/macrolog.db` preserves user data across CI/CD releases.
- **SQLite Concurrency:** Enabling `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000`, and `PRAGMA foreign_keys = ON` allows concurrent reads alongside writes without immediate `SQLITE_BUSY` failures.
- **Scale Migration Path:** Because all queries go through Prisma ORM, moving to multi-user hosted PostgreSQL later requires swapping the datasource/adapter and adding a `userId` foreign key across tables without rewriting application logic.

---

## 8. Decoupled Release Lifecycles (Web CI/CD vs. Native iOS Client)

| Layer | How Updates Ship | When You Touch It |
|---|---|---|
| **Web App + API + DB (`app/`, `prisma/`)** | Automated GitHub Actions on merge to `main` → builds `deploy.zip` → deploys to Azure → runs `prisma migrate deploy` | Every web/API/UI/AI PR merge (zero manual deploy steps) |
| **iPhone Sync App (`ios/MacroLogSync/`)** | Local Xcode build (`Cmd + R`) or `bash scripts/renew-ios-sync.sh` over Wi-Fi | Only when Swift code changes, or every ~7 days to renew a free Apple Personal Team signature |

Because the iPhone app only talks to a stable JSON contract (`POST /api/workouts/import-health`), all web UI, recovery math, database migrations, and AI model upgrades ship independently without rebuilding the phone app.
