#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_PATH="$SCRIPT_DIR/../ios/MacroLogSync/MacroLogSync.xcodeproj"
DERIVED_DATA="${TMPDIR:-/tmp}/macrolog-sync-build"

if ! xcodebuild -version >/dev/null 2>&1; then
  if [ -d "/Applications/Xcode.app/Contents/Developer" ]; then
    export DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer"
  fi
fi

if ! xcodebuild -version >/dev/null 2>&1; then
  echo "Full Xcode is not installed or active via xcode-select."
  exit 1
fi

DEVICE_ID="${IOS_DEVICE_ID:-}"
if [ -z "$DEVICE_ID" ]; then
  DEVICE_ID="$(xcrun devicectl list devices 2>/dev/null | awk '/iPhone/ {for(i=1;i<=NF;i++) if ($i ~ /^[0-9A-Fa-f-]{36}$/) {print $i; exit}}')"
fi

if [ -z "$DEVICE_ID" ]; then
  echo "No paired iPhone found. Connect via USB or pair via Xcode -> Devices and Simulators (Connect via network), or pass IOS_DEVICE_ID."
  exit 1
fi

echo "Building MacroLogSync for device $DEVICE_ID..."
xcodebuild \
  -project "$PROJECT_PATH" \
  -scheme MacroLogSync \
  -configuration Debug \
  -destination "id=$DEVICE_ID" \
  -derivedDataPath "$DERIVED_DATA" \
  -allowProvisioningUpdates \
  build

APP_PATH="$DERIVED_DATA/Build/Products/Debug-iphoneos/MacroLogSync.app"
echo "Installing $APP_PATH onto iPhone ($DEVICE_ID)..."
xcrun devicectl device install app --device "$DEVICE_ID" "$APP_PATH"
echo "Done. 7-day signing window renewed."
