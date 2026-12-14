// Prisma 7 config
import { defineConfig } from "prisma/config";

const dbUrl =
  process.env.DATABASE_URL ||
  (process.env.DATABASE_PATH ? `file:${process.env.DATABASE_PATH}` : "file:./dev.db");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: dbUrl,
  },
});
