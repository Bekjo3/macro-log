import fs from "fs";
import path from "path";

export function resolveSqliteDbPath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  const dbPath = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), "dev.db");

  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dbPath;
}

export function resolveSqliteDbUrl(): string {
  if (process.env.DATABASE_URL?.startsWith("libsql://")) {
    return process.env.DATABASE_URL;
  }
  return `file:${resolveSqliteDbPath()}`;
}
