# iOS HealthKit Security Model & Azure Deployment Internals

This document explains two foundational pieces of MacroLog's architecture from first principles:

1. **Why a website cannot read Apple Health** — how browser sandboxes, iOS Mach-O binaries, code signing, kernel entitlements, and end-to-end encryption work together to force a native Swift push app (`ios/MacroLogSync`).
2. **What ships inside `deploy.zip` and why database migrations run on `/home/data/macrolog.db`** — how code updates in `/home/site/wwwroot` stay separate from your persistent SQLite data file in `/home/data/`.

---

## Part 1: Browser Sandboxes vs. Native iOS Binaries & HealthKit

### 1.1 The Browser Sandbox Wall

When you open `https://macrolog.dev` in iOS Safari or Chrome, your JavaScript code does **not** run directly on iOS hardware. It runs inside an unprivileged **Web Content Renderer process** managed by the browser:

- **No raw OS syscalls:** The Web Content process is placed in a strict OS sandbox profile. Even if malicious JavaScript compromised the JS engine, the kernel blocks it from opening arbitrary local databases, reading the iOS Keychain, or querying system daemons like Apple Health (`healthd`).
- **Standardized W3C Web APIs only:** JavaScript can only touch device features that browser vendors (Apple WebKit, Google Blink, Mozilla Gecko) deliberately expose as standardized APIs — such as `navigator.mediaDevices` (camera), `<input type="file">` (manual file picker), or `navigator.geolocation` (GPS), all gated behind per-origin permission prompts.
- **No `window.healthkit`:** Neither the W3C nor Apple WebKit exposes any JavaScript API for Apple HealthKit. A web page literally has no function it can call to list your workouts, heart rate samples, or swim laps.

```mermaid
flowchart TB
    subgraph Browser["1. Web App inside Safari (Sandboxed)"]
        JS["Next.js Frontend (JavaScript)"]
        WebAPI["W3C Web APIs only<br/>(fetch, camera, file picker)"]
        NoHK["No HealthKit API<br/>(window.healthkit does not exist)"]
        JS --> WebAPI
        JS -.-x NoHK
    end

    subgraph OS["2. iOS Operating System"]
        Sandbox["WebKit Process Sandbox<br/>(blocks arbitrary IPC & local DBs)"]
        Healthd["healthd Daemon<br/>(verifies code signature + entitlements)"]
        HKDB[("Encrypted HealthKit SQLite<br/>(iOS Data Protection)")]
        Sandbox -.-x Healthd
        Healthd <--> HKDB
    end

    subgraph Native["3. Signed Native App (ios/MacroLogSync)"]
        Swift["Swift Binary (arm64 Mach-O)<br/>links HealthKit.framework"]
        Ent["Embedded Entitlements + Provisioning Profile<br/>(com.apple.developer.healthkit)"]
        UserPrompt["Runtime OS Permission Sheet<br/>(HKHealthStore.requestAuthorization)"]
        Swift --> Ent --> UserPrompt --> Healthd
    end
```

---

### 1.2 What Makes a Native iOS App Different Under the Hood

To talk to Apple HealthKit, code must cross three OS trust boundaries that a browser tab can never satisfy:

#### A. Compiled Mach-O Binary & Code Signing (`codesign`)
- **Web app:** Plain text HTML/JS downloaded over HTTPS every time you visit a URL. It has no OS identity.
- **Native app:** Xcode compiles the Swift files in `ios/MacroLogSync/MacroLogSync/` into a native **arm64 Mach-O binary** linked against Apple's `HealthKit.framework`.
- During the build, `codesign` hashes the binary and attaches:
  1. **Your developer certificate** (`Apple Development: ...`), generated in your macOS login Keychain.
  2. **An entitlements blob (`.xcent`)** compiled from `ios/MacroLogSync/MacroLogSync/MacroLogSync.entitlements`:
     ```xml
     <dict>
       <key>com.apple.developer.healthkit</key>
       <true/>
     </dict>
     ```
  3. **A provisioning profile (`embedded.mobileprovision`)** issued by Apple's servers binding together:
     - Your **Team ID** (free Apple ID Personal Team or paid Developer Program)
     - The app's **Bundle Identifier**
     - Your specific **iPhone hardware UDID** (for sideloading without the App Store)
     - An **expiration timestamp** (7 days for a free Personal Team, 1 year for a paid \$99/yr account)

#### B. Kernel Enforcement on Your iPhone (AMFI, Trust & Developer Mode)
When you tap **Run** in Xcode or tap the **MacroLog Sync** icon on your Home Screen:
1. The iOS kernel's **Apple Mobile File Integrity (`AMFI`)** subsystem checks the binary signature against `embedded.mobileprovision` before executing a single instruction. If a single byte of the binary or entitlements was tampered with, iOS kills the launch immediately.
2. For apps signed with a personal developer certificate (not an App Store certificate), iOS adds two intentional friction gates so users can't be tricked into installing hidden trackers:
   - **VPN & Device Management (`Settings -> General`):** You explicitly tell iOS to trust your developer certificate.
   - **Developer Mode (`Settings -> Privacy & Security`):** Enables running locally signed binaries on iOS 16+. Once enabled, you do not have to re-enable Developer Mode each time you open the app; it stays on until you turn it off. (With a free Apple ID, the *signature itself* simply needs a quick Xcode refresh every 7 days.)

#### C. The Three-Gate HealthKit Authorization Chain
Even after the binary starts running, Apple's `healthd` daemon enforces three separate checks before `HealthKitManager.swift` can read a single workout:

1. **Static Capability Check (Entitlement):** `healthd` inspects the calling process's kernel entitlements for `com.apple.developer.healthkit = true`. Without it, queries fail immediately even if the user wanted to allow them.
2. **Purpose String Check (`Info.plist`):** iOS reads `NSHealthShareUsageDescription` from `Info.plist` (`"Reads your Apple Watch workouts, swim laps, and running splits so you can sync them to MacroLog."`). If that key is missing, iOS terminates the app at launch when HealthKit is requested so no app can silently ask for health data without explaining why.
3. **Runtime Per-Data-Type Consent + Data Protection:** `HealthKitManager.requestAuthorization()` triggers the system-controlled iOS Health permission sheet (`HKHealthStore.requestAuthorization`). MacroLog asks **only** for read access (`toShare: []`) to workouts, active/basal energy, heart rate, swim distance/stroke count, and run/cycle distance. Furthermore, the underlying HealthKit store on disk uses **iOS Data Protection** (`ProtectedUnlessUnlocked`) — meaning HealthKit data is encrypted with keys derived from your iPhone passcode/Face ID and is inaccessible while the phone is locked.

---

### 1.3 Why Apple Has No Cloud "Pull" API (Forcing the Push Webhook)

A common question is: *"My Apple Watch already syncs workouts to iCloud — why can't Azure just call an Apple Health API once a day and pull my workouts directly?"*

There is no Apple Health REST API for third-party servers because of how Apple protects health privacy:
- Apple Health backups in iCloud use **end-to-end encryption** tied to your Apple ID and device passcodes/keys. Apple itself cannot decrypt your workout history in iCloud to serve it via OAuth tokens the way Strava, Fitbit, or Garmin can.
- Because the **iPhone itself** holds the decrypted HealthKit database while unlocked, any integration must follow a **Push** model rather than a **Pull** model:

```mermaid
flowchart LR
    CloudX["No Cloud Pull API<br/>(Azure cannot call Apple iCloud)"]
    iPhone["Unlocked iPhone<br/>(decrypted HealthKit DB)"]
    SwiftApp["MacroLogSync.app<br/>(reads HKWorkout + laps/splits)"]
    Keychain["iOS Keychain<br/>(holds HEALTH_WEBHOOK_SECRET)"]
    API["https://macrolog.dev/api/workouts/import-health<br/>(timingSafeEqual check + WorkoutLog.externalId upsert)"]

    CloudX -.-x API
    iPhone --> SwiftApp
    Keychain --> SwiftApp
    SwiftApp -- "HTTPS POST + x-webhook-secret" --> API
```

In this setup:
- **Zero third parties:** Unlike commercial sync apps that route your Apple Health JSON through their own servers or analytics SDKs, `MacroLogSync` sends data straight from your phone over TLS directly to `macrolog.dev` (your own Azure App Service).
- **Local vs. Production URL:** In `ContentView` -> Server Settings, pointing the app to `http://192.168.x.x:3000` (allowed only for local Wi-Fi testing via `NSAppTransportSecurity` / `NSAllowsLocalNetworking` in `Info.plist`) syncs to your Mac's `dev.db`. Pointing it to `https://macrolog.dev` uses strict HTTPS (App Transport Security) and writes straight into your Azure SQLite database.
- **How secrets stay matched without hardcoding:** Nothing secret is ever committed into the Swift repository. You paste `HEALTH_WEBHOOK_SECRET` once into the app's Server Settings UI, which writes it into the **iOS Keychain** (`MacroLogClient.swift`). When the app sends `x-webhook-secret` in the HTTP header, Next.js compares it against `process.env.HEALTH_WEBHOOK_SECRET` configured in Azure App Settings using constant-time comparison (`verifyWebhookSecret`).
- **Idempotency across retries:** Each Apple Health workout has an immutable UUID (`HKWorkout.uuid`). `HealthKitManager` sends it as `externalId`, and the database table stores `WorkoutLog.externalId` with a `@unique` constraint. If your Wi-Fi drops mid-sync or you tap **Sync All** twice, `/api/workouts/import-health` sees the matching `externalId` and skips the duplicate instead of creating double rows.

---

## Part 2: Azure Deployment Packaging (`deploy.zip`) & SQLite Migrations

Every merge or push to `main` triggers `.github/workflows/azure-webapp.yml` to build the app cleanly from source, ship a single zip package to Azure App Service, and boot the server against your existing SQLite database.

### 2.1 What `deploy.zip` Contains (and What Gets Left Out)

GitHub Actions builds the app on an ephemeral `ubuntu-latest` VM (Node 24.x) and packages the output into `deploy.zip`:

```bash
npm ci
npx prisma generate --config prisma7.config.ts
npm run build
zip -q -r deploy.zip .next public prisma scripts app package.json package-lock.json next.config.ts prisma7.config.ts proxy.ts tsconfig.json node_modules
```

| Included in `deploy.zip` | Why Azure needs it at runtime |
|---|---|
| `.next/` | Compiled Next.js 16 server bundles, route handlers (`/api/*`), SSR pages, and hashed client JS/CSS assets produced by `npm run build`. |
| `app/` & `proxy.ts` | Source files and generated Prisma Client (`app/generated/prisma`, built during CI by `prisma generate` before `next build`). |
| `prisma/` | `schema.prisma`, `seed.ts`, exercise catalog JSON, and the `prisma/migrations/` folder of timestamped SQL files needed by `migrate deploy` on startup. |
| `scripts/` | Contains `scripts/azure-start.sh`, the startup entrypoint Azure invokes when the container boots. |
| `public/` | Static assets served directly by Next.js. |
| `node_modules/` | Production runtime packages (`next`, `@prisma/client`, `@prisma/adapter-libsql`, `tsx`, `prisma` CLI) so the container boots immediately without running `npm install` on Azure. |
| Config files (`package.json`, `next.config.ts`, `prisma7.config.ts`, `tsconfig.json`) | Runtime configuration for Next.js and Prisma 7 datasource resolution (`DATABASE_PATH` -> `file:/home/data/macrolog.db`). |

**Why zip it instead of passing raw folders between GitHub Actions jobs?**
`actions/upload-artifact@v4` skips hidden dotfiles (like `.next` and `node_modules/.bin` or `.prisma`) by default unless configured carefully. Compressing everything into `deploy.zip` ensures `.next` and all symlinks/hidden files survive transfer from the `build` job to the `deploy` job intact.

**What is explicitly NOT inside `deploy.zip`:**
- `.env*` files (secrets like `GEMINI_API_KEY`, `AUTH_SECRET`, `OWNER_EMAIL`, and `HEALTH_WEBHOOK_SECRET` live only in Azure App Settings / environment variables).
- `dev.db` (your local Mac SQLite database is ignored by git and never overwrites production data).
- `ios/` (the Xcode Swift project is only for building `MacroLogSync` onto your iPhone; Azure has no use for it).

---

### 2.2 Ephemeral Code vs. Persistent Database Storage

Understanding why migrations are required comes down to realizing that **your application code** and **your database file** live in two different places on Azure:

```mermaid
flowchart LR
    subgraph Replaced["Replaced on Every Deployment (/home/site/wwwroot)"]
        NextJS["Compiled Next.js App (.next, app/)"]
        MigrationsDir["prisma/migrations/*.sql"]
        StartScript["scripts/azure-start.sh"]
    end

    subgraph Persistent["Persisted Forever Across Deployments (/home/data/)"]
        DB[("macrolog.db (SQLite)<br/>UserProfile, WorkoutLog, FoodLog,<br/>_prisma_migrations ledger")]
    end

    StartScript -- "1. Runs prisma migrate deploy" --> MigrationsDir
    MigrationsDir -- "2. Applies ONLY unapplied .sql files" --> DB
    StartScript -- "3. Runs seed.ts --if-empty" --> DB
    StartScript -- "4. exec next start" --> NextJS
    NextJS <--> DB
```

1. **App folder (`/home/site/wwwroot`):** Every time `azure/webapps-deploy@v3` deploys a new `deploy.zip`, Azure extracts the zip into `/home/site/wwwroot`, replacing the old `.next` build and JavaScript code completely.
2. **Database folder (`/home/data/macrolog.db`):** Because Azure App Settings sets `WEBSITES_ENABLE_APP_SERVICE_STORAGE=true` and `DATABASE_PATH=/home/data/macrolog.db`, `/home/data/` lives on persistent Azure storage. Redeploying code **never wipes or overwrites** `macrolog.db` — your workouts, meals, profiles, and goals stay untouched.

---

### 2.3 Why Migrations Are Needed (and How `azure-start.sh` Runs Them Safely)

Because `/home/data/macrolog.db` persists from earlier deployments, **its table columns reflect whatever schema existed when those tables were created** — not the new code you just deployed.

#### What breaks without migrations
Suppose a PR adds a new `externalId` column to `WorkoutLog` in `prisma/schema.prisma`:
- Your updated Next.js code in `/home/site/wwwroot` generates SQL queries like `SELECT id, externalId, ... FROM WorkoutLog`.
- Meanwhile, `/home/data/macrolog.db` on Azure was created weeks ago and only has the old columns.
- The moment the first page or API call runs, SQLite throws: `SqliteError: no such column: WorkoutLog.externalId`.

#### How `scripts/azure-start.sh` prevents that automatically
Before Next.js starts accepting HTTP traffic, Azure executes `bash scripts/azure-start.sh`:

```bash
echo "[azure-start] Running Prisma migrations on $DB_FILE..."
node ./node_modules/prisma/build/index.js migrate deploy --config prisma7.config.ts

echo "[azure-start] Seeding exercise catalog if empty..."
node ./node_modules/tsx/dist/cli.mjs prisma/seed.ts --if-empty

echo "[azure-start] Starting Next.js on port ${PORT:-8080}..."
exec node ./node_modules/next/dist/bin/next start -p "${PORT:-8080}" -H 0.0.0.0
```

Here is what happens step by step on container boot:

1. **Direct Node invocation (`node ./node_modules/...`):** Instead of calling `npx` (which can fail if `PATH` or `.bin` symlinks behave oddly across zip extraction), the script executes Prisma's JS CLI entrypoint directly using the `node_modules` bundled inside `deploy.zip`.
2. **Checking `_prisma_migrations` inside `macrolog.db`:** Prisma keeps an internal tracking table called `_prisma_migrations` inside your live SQLite database recording the exact name and checksum of every migration folder already applied on Azure.
3. **Applying only new migrations (`migrate deploy`):**
   - Already-applied migrations (e.g., `20261122080029_init`, `20261214005220_add_strength_recovery_and_sport_goals`, etc.) are skipped immediately.
   - Any brand-new migration folder shipped in the new `deploy.zip` — for example, adding a column via:
     ```sql
     ALTER TABLE "WorkoutLog" ADD COLUMN "externalId" TEXT;
     CREATE UNIQUE INDEX "WorkoutLog_externalId_key" ON "WorkoutLog"("externalId");
     ```
     is executed inside a transaction against `/home/data/macrolog.db` and recorded in `_prisma_migrations`. All existing rows stay intact with `externalId = NULL` until updated.
4. **Idempotent initial seeding (`seed.ts --if-empty`):** If `macrolog.db` is brand new (zero exercises), it populates the 887-exercise catalog once. On normal redeployments where exercises already exist, `--if-empty` exits immediately without touching anything.
5. **Handing over PID 1 (`exec next start`):** Once the schema on disk matches the generated Prisma Client in `app/generated/prisma` 1:1, `exec` replaces the shell process with Next.js listening on `0.0.0.0:${PORT:-8080}` so Azure's health probe passes and live traffic flows.
