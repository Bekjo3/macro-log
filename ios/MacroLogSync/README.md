# MacroLog Sync (iOS HealthKit Companion)

Tiny SwiftUI app that reads your Apple Watch workouts (swim laps with stroke types, stroke counts, rest intervals, running splits, elevation, heart rate, and calories) directly from Apple HealthKit and sends them to `/api/workouts/import-health`.

## Setup ($0 — No App Store / No Paid Developer Account Needed)

1. Install **Xcode** from the Mac App Store.
2. On your iPhone, turn on **Developer Mode**:
   - `Settings → Privacy & Security → Developer Mode` → toggle ON and restart your iPhone.
3. Plug your iPhone into your Mac once with a cable and tap **Trust** on your iPhone.
4. Open `ios/MacroLogSync/MacroLogSync.xcodeproj` in Xcode:
   - Click **MacroLogSync** in the left sidebar → **Signing & Capabilities**.
   - Select your Apple ID under **Team** (`Personal Team`).
   - Change **Bundle Identifier** from `dev.macrolog.MacroLogSync` to something unique (e.g. `com.<yourname>.macrologsync`).
   - Select your iPhone at the top bar and click **Run (▶)**.
5. First time opening the app on iPhone:
   - If iOS asks to trust your developer certificate: `Settings → General → VPN & Device Management` → tap your Apple ID → **Trust**.
   - Allow **Apple Health** workout permissions when prompted.
   - Open **Server Settings** in the app, confirm Server URL is `https://macrolog.dev`, paste your `HEALTH_WEBHOOK_SECRET` (same value set in Azure Portal Environment variables), and tap **Test Connection**.

## Wireless Re-Signing Every 7 Days (Free Personal Team Limit)

Free Apple ID installs expire after 7 days (you can still sync workouts unlimited times per day during those 7 days). Once your iPhone is paired in Xcode (`Window → Devices and Simulators → Connect via network`), run:

```bash
bash scripts/renew-ios-sync.sh
```

Or schedule it via `launchd` every 5 days while your Mac is awake on home Wi-Fi.
