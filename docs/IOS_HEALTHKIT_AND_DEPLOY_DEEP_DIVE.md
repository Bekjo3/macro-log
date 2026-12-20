# iOS HealthKit Integration & Azure Deployment Internals

Technical reference covering the iOS HealthKit security boundary (`ios/MacroLogSync`) and Azure App Service packaging and migration lifecycle (`.github/workflows/azure-webapp.yml`, `scripts/azure-start.sh`).

---

## 1. Browser Sandbox vs. Native iOS HealthKit Access

### 1.1 Web Content Sandbox Constraints
Browser-hosted web applications execute inside an OS-sandboxed Web Content Renderer process limited to standardized Web APIs (`fetch`, `navigator.mediaDevices`, file inputs). Neither W3C specifications nor WebKit expose a JavaScript API to query Apple HealthKit or communicate with the `healthd` system daemon.

```mermaid
flowchart TB
    subgraph Browser["Web Client (Sandboxed Renderer)"]
        JS["Next.js Client"]
        WebAPI["Standard Web APIs only<br/>(no HealthKit interface)"]
        JS --> WebAPI
    end

    subgraph OS["iOS Subsystem"]
        Sandbox["WebKit Sandbox<br/>(blocks local IPC & system stores)"]
        Healthd["healthd Daemon<br/>(enforces signature + entitlements)"]
        HKDB[("HealthKit Store<br/>(iOS Data Protection)")]
        Sandbox -.-x Healthd
        Healthd <--> HKDB
    end

    subgraph Native["Native Client (ios/MacroLogSync)"]
        Swift["arm64 Mach-O Binary<br/>links HealthKit.framework"]
        Ent["Signed Entitlements + Provisioning Profile<br/>(com.apple.developer.healthkit)"]
        Auth["HKHealthStore.requestAuthorization"]
        Swift --> Ent --> Auth --> Healthd
    end
```

### 1.2 Native Binary Requirements & OS Enforcement
Reading `HKWorkout` records requires a compiled arm64 Mach-O binary (`ios/MacroLogSync`) crossing three OS trust checks:

1. **Code Signing & Entitlements (`codesign`):**
   - Compiles `ios/MacroLogSync/MacroLogSync/MacroLogSync.entitlements` (`com.apple.developer.healthkit = true`) into the binary's `.xcent` signature blob.
   - Embeds `embedded.mobileprovision` binding the signing Team ID, bundle identifier, authorized device UDIDs (for non-App Store builds), and profile expiration (7 days for Personal Team provisioning, 1 year for paid Apple Developer Program provisioning).
   - iOS Apple Mobile File Integrity (`AMFI`) validates the signature before launch and requires local developer certificate trust (`VPN & Device Management`) and `Developer Mode` enabled on-device for locally signed builds.

2. **Purpose String (`Info.plist`):**
   - Requires `NSHealthShareUsageDescription`; `healthd` terminates callers missing a declared usage string at authorization time.

3. **Per-Type Authorization & Data Protection (`HealthKitManager.swift`):**
   - `HKHealthStore.requestAuthorization(toShare: [], read: ...)` requests read-only access to workouts, active/basal energy, heart rate, swim distance/stroke count, and run/cycle distance.
   - On-disk HealthKit records are encrypted via iOS Data Protection (`ProtectedUnlessUnlocked`) and unreadable while the device is locked.

### 1.3 Push Webhook Ingestion (`POST /api/workouts/import-health`)
HealthKit iCloud backups are end-to-end encrypted; Apple exposes no cloud REST API for server-side pulls. MacroLog therefore uses an on-device **push** webhook:

```mermaid
flowchart LR
    iPhone["Unlocked iPhone<br/>(HealthKit Store)"] --> SwiftApp["MacroLogSync<br/>(queries HKWorkout + events)"]
    Keychain["iOS Keychain<br/>(x-webhook-secret)"] --> SwiftApp
    SwiftApp -- "HTTPS POST /api/workouts/import-health" --> Server["Next.js Route Handler<br/>(constant-time secret verify + externalId dedup)"]
    Server --> DB[("SQLite (/home/data/macrolog.db)")]
```

- **Transport:** Production targets enforce HTTPS via iOS App Transport Security (`https://macrolog.dev`). Local development over LAN (`192.168.0.0/16`) is explicitly scoped in `Info.plist` via `NSAppTransportSecurity` (`NSAllowsLocalNetworking` + `NSExceptionDomains`).
- **Authentication:** `MacroLogClient.swift` stores the webhook secret in iOS Keychain and attaches it via the `x-webhook-secret` header. Both `proxy.ts` and `app/api/workouts/import-health/route.ts` validate it with `crypto.timingSafeEqual`.
- **Idempotency:** Each `HKWorkout.uuid` is transmitted as `externalId`, backed by a `UNIQUE` index on `WorkoutLog.externalId` so retried or repeated syncs skip existing workouts and return `skippedCount`.

---

## 2. Azure CI/CD Packaging (`deploy.zip`) & SQLite Migrations

### 2.1 Artifact Packaging (`.github/workflows/azure-webapp.yml`)
Merges to `main` build the Next.js application on `ubuntu-latest` (Node 24.x) and ship a single `deploy.zip` artifact to Azure App Service via `azure/webapps-deploy@v3`:

```bash
npm ci
npx prisma generate --config prisma7.config.ts
npm run build
zip -q -r deploy.zip .next public prisma scripts app package.json package-lock.json next.config.ts prisma7.config.ts proxy.ts tsconfig.json node_modules
```

| Path in `deploy.zip` | Runtime Role |
|---|---|
| `.next/` | Compiled Next.js 16 server runtime, API route handlers, and hashed static assets. |
| `app/` & `proxy.ts` | Application code, edge auth proxy, and CI-generated Prisma Client (`app/generated/prisma`). |
| `prisma/` | `schema.prisma`, `seed.ts`, exercise dataset JSON, and timestamped SQL migrations (`prisma/migrations/`). |
| `scripts/` | Startup script (`scripts/azure-start.sh`). |
| `public/` | Static public assets. |
| `node_modules/` | Pre-installed production and migration dependencies (`next`, `prisma`, `@prisma/adapter-libsql`, `tsx`). |
| Root config files | `package.json`, `package-lock.json`, `next.config.ts`, `prisma7.config.ts`, `tsconfig.json`. |

Packaging as `.zip` preserves dotfiles (`.next`, `node_modules/.bin`, `.prisma`) across `actions/upload-artifact@v4`. Secrets (`.env*`), local SQLite databases (`dev.db`), and native iOS sources (`ios/`) are excluded.

### 2.2 Persistent Storage Separation & Startup Migrations (`scripts/azure-start.sh`)
Azure App Service replaces `/home/site/wwwroot` on every deployment while persisting `/home/data/` across deployments when `WEBSITES_ENABLE_APP_SERVICE_STORAGE=true` (`DATABASE_PATH=/home/data/macrolog.db`):

```mermaid
flowchart LR
    subgraph Replaced["Ephemeral on Deploy (/home/site/wwwroot)"]
        Next["Compiled .next + app/"]
        SQL["prisma/migrations/*.sql"]
        Boot["scripts/azure-start.sh"]
    end

    subgraph Persistent["Persistent Storage (/home/data/)"]
        DB[("macrolog.db<br/>Application tables + _prisma_migrations")]
    end

    Boot -- "1. migrate deploy" --> SQL --> DB
    Boot -- "2. seed.ts --if-empty" --> DB
    Boot -- "3. exec next start" --> Next <--> DB
```

1. **Why migrations run at container boot:** `/home/site/wwwroot` receives updated Prisma queries immediately upon deploy, whereas `/home/data/macrolog.db` retains the schema from prior deploys. Without applying pending schema changes (such as `ALTER TABLE "WorkoutLog" ADD COLUMN "externalId" TEXT`), queries against new fields fail at runtime.
2. **Idempotent migration execution:** `scripts/azure-start.sh` invokes Prisma directly via Node (`node ./node_modules/prisma/build/index.js migrate deploy --config prisma7.config.ts`). Prisma checks the `_prisma_migrations` table inside `macrolog.db`, skips previously applied migrations, and executes only unapplied `.sql` files without truncating existing rows.
3. **Seed & process handoff:** `node ./node_modules/tsx/dist/cli.mjs prisma/seed.ts --if-empty` populates the exercise catalog only when empty, and `exec node ./node_modules/next/dist/bin/next start -p "${PORT:-8080}" -H 0.0.0.0` hands PID 1 to Next.js once the on-disk schema matches the generated Prisma Client.
