#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$APP_DIR"

DB_FILE="${DATABASE_PATH:-/home/data/macrolog.db}"
mkdir -p "$(dirname "$DB_FILE")"
export DATABASE_PATH="$DB_FILE"

echo "[azure-start] Running Prisma migrations on $DB_FILE..."
node ./node_modules/prisma/build/index.js migrate deploy --config prisma7.config.ts

echo "[azure-start] Seeding exercise catalog if empty..."
node ./node_modules/tsx/dist/cli.mjs prisma/seed.ts --if-empty

echo "[azure-start] Starting Next.js on port ${PORT:-8080}..."
exec node ./node_modules/next/dist/bin/next start -p "${PORT:-8080}" -H 0.0.0.0
