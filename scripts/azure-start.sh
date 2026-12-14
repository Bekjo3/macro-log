#!/usr/bin/env bash
set -euo pipefail

DB_FILE="${DATABASE_PATH:-/home/data/macrolog.db}"
mkdir -p "$(dirname "$DB_FILE")"
export DATABASE_PATH="$DB_FILE"

npx prisma migrate deploy --config prisma7.config.ts
npx tsx prisma/seed.ts --if-empty

exec npx next start -p "${PORT:-8080}" -H 0.0.0.0
