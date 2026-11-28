#!/usr/bin/env node
/**
 * Applies pending migrations before a build.
 *
 * `npm run migrate:up` runs on every `npm run build` (and therefore on every
 * Vercel deployment), so it has to cope with environments that have no database:
 *
 * - On Vercel (`VERCEL_ENV` is set) a missing DATABASE_URL_UNPOOLED is a
 *   configuration error: fail the build rather than deploy with a stale schema.
 * - Everywhere else (local builds, CI, Playwright) it logs and skips, so
 *   `npm run build` still works without database credentials.
 *
 * It loads `.env.local` and `.env` when present, because node-pg-migrate only
 * reads process.env and this repo keeps local secrets in `.env.local`.
 */

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const ENV_FILES = [".env.local", ".env"];

function loadEnvFiles() {
  for (const file of ENV_FILES) {
    const path = `${root}${file}`;
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
      if (!match) continue;
      const [, key, rawValue] = match;
      if (process.env[key] !== undefined) continue;
      const value = rawValue.trim().replace(/^(['"])(.*)\1$/, "$2");
      process.env[key] = value;
    }
  }
}

loadEnvFiles();

const databaseUrl = process.env.DATABASE_URL_UNPOOLED?.trim();

if (!databaseUrl) {
  const hint =
    "DATABASE_URL_UNPOOLED is not set. Copy it from Vercel -> Storage -> Neon into .env.local.";

  if (process.env.VERCEL_ENV) {
    console.error(`[migrate] ${hint} Refusing to build on Vercel without it.`);
    process.exit(1);
  }

  console.log(`[migrate] ${hint} Skipping migrations.`);
  process.exit(0);
}

const cli = `${root}node_modules/node-pg-migrate/bin/node-pg-migrate.js`;
const args = [
  cli,
  "up",
  "--migrations-dir",
  "migrations",
  "--database-url-var",
  "DATABASE_URL_UNPOOLED",
  ...process.argv.slice(2),
];

const child = spawn(process.execPath, args, { cwd: root, stdio: "inherit" });
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
