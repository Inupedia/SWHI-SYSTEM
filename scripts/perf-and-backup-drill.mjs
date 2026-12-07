#!/usr/bin/env node
/**
 * Sprint 7 Performance Baseline (50 concurrent active users) & PostgreSQL Backup/Restore Drill (T25).
 * Runs against REAL PostgreSQL 16 + REAL Fastify Platform API.
 */
import { execSync } from 'node:child_process';
import os from 'node:os';
import { buildPlatformApiApp } from '../services/platform-api/dist/app.js';
import { loadConfig } from '../services/platform-api/dist/config/env.js';
import { hashPassword } from '../services/platform-api/dist/auth/crypto.js';
import { createDbPool } from '../services/platform-api/dist/db/pool.js';
import { runMigrations } from '../services/platform-api/dist/scripts/migrate.js';

const MIGRATION_URL =
  process.env.DATABASE_MIGRATION_URL ||
  'postgresql://swhi_migrator:swhi_dev_migrator_password@127.0.0.1:54329/swhi_system';
const APP_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://swhi_app:swhi_dev_app_password@127.0.0.1:54329/swhi_system';
const ORIGIN = 'http://127.0.0.1:5173';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function main() {
  await runMigrations(MIGRATION_URL);

  const pool = createDbPool(MIGRATION_URL);
  await pool.query(
    `TRUNCATE TABLE notifications, user_preferences, app_grants, apps, sessions, user_roles, audit_events, users CASCADE`
  );

  // Seed 50 active employee users (share precomputed Argon2id hash to speed setup; login still runs real Argon2id verify)
  const sharedPassword = 'PerfUserStrongPass!2026';
  const pwHash = await hashPassword(sharedPassword);

  const logins = [];
  for (let i = 1; i <= 50; i++) {
    const login = `perf.user${i}`;
    logins.push(login);
    const ins = await pool.query(
      `INSERT INTO users (login, display_name, password_hash, status) VALUES ($1, $2, $3, 'active') RETURNING id`,
      [login, `压测员工${i}`, pwHash]
    );
    await pool.query(
      `INSERT INTO user_roles (user_id, role_name) VALUES ($1, 'employee')`,
      [ins.rows[0].id]
    );
  }
  await pool.end();

  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: APP_DB_URL,
    TRUSTED_ORIGINS: ORIGIN,
    LOGIN_RATE_LIMIT_MAX: '500',
  });
  const api = buildPlatformApiApp({ config, logger: false });
  await api.app.ready();

  // Measure Argon2id login cost independently (plan.md §11.1)
  const loginLatencies = [];
  const cookies = [];
  for (const login of logins) {
    const t0 = performance.now();
    const res = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: ORIGIN },
      payload: { login, password: sharedPassword },
    });
    loginLatencies.push(performance.now() - t0);
    if (res.statusCode !== 200) throw new Error(`Login failed for ${login}: ${res.statusCode}`);
    const rawCookie = Array.isArray(res.headers['set-cookie'])
      ? res.headers['set-cookie'][0]
      : String(res.headers['set-cookie']);
    cookies.push(rawCookie.split(';')[0]);
  }
  loginLatencies.sort((a, b) => a - b);

  // 50 concurrent active users executing 3 rounds of (session + apps + preferences) = 450 requests
  const readLatencies = [];
  let failures = 0;
  const endpoints = ['/api/v1/auth/session', '/api/v1/me/apps', '/api/v1/me/preferences'];

  for (let round = 0; round < 3; round++) {
    await Promise.all(
      cookies.map(async (cookie) => {
        for (const url of endpoints) {
          const t0 = performance.now();
          const res = await api.app.inject({ method: 'GET', url, headers: { cookie } });
          readLatencies.push(performance.now() - t0);
          if (res.statusCode !== 200) failures += 1;
        }
      })
    );
  }
  readLatencies.sort((a, b) => a - b);

  await api.close();

  // Real PostgreSQL Backup & Isolated Restore Drill
  execSync(
    `docker exec swhi-system-postgres-dev pg_dump -U swhi_migrator -d swhi_system --format=custom --file=/tmp/swhi_drill.dump`,
    { stdio: 'pipe' }
  );
  execSync(
    `docker exec swhi-system-postgres-dev psql -U swhi_migrator -d postgres -c "DROP DATABASE IF EXISTS swhi_restore_drill;" -c "CREATE DATABASE swhi_restore_drill;"`,
    { stdio: 'pipe' }
  );
  execSync(
    `docker exec swhi-system-postgres-dev pg_restore -U swhi_migrator -d swhi_restore_drill --no-owner /tmp/swhi_drill.dump`,
    { stdio: 'pipe' }
  );
  const restoredCounts = execSync(
    `docker exec swhi-system-postgres-dev psql -U swhi_migrator -d swhi_restore_drill -t -A -c "SELECT (SELECT count(*) FROM users) || ',' || (SELECT count(*) FROM sessions) || ',' || (SELECT count(*) FROM user_preferences) || ',' || (SELECT count(*) FROM schema_migrations);"`,
    { encoding: 'utf8' }
  ).trim();
  // Clean up drill DB & temp dump file
  execSync(
    `docker exec swhi-system-postgres-dev sh -c 'rm -f /tmp/swhi_drill.dump && psql -U swhi_migrator -d postgres -c "DROP DATABASE IF EXISTS swhi_restore_drill;"'`,
    { stdio: 'pipe' }
  );

  const [restoredUsers, restoredSessions, restoredPrefs, restoredMigs] = restoredCounts
    .split(',')
    .map(Number);

  const report = {
    measuredAt: new Date().toISOString(),
    machine: {
      platform: os.platform(),
      arch: os.arch(),
      cpus: os.cpus().length,
      totalMemGb: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
      nodeVersion: process.version,
    },
    argon2LoginBenchmark: {
      samples: loginLatencies.length,
      p50Ms: percentile(loginLatencies, 50),
      p95Ms: percentile(loginLatencies, 95),
    },
    concurrent50UsersReadBenchmark: {
      concurrentUsers: 50,
      totalRequests: readLatencies.length,
      failures,
      p50Ms: percentile(readLatencies, 50),
      p95Ms: percentile(readLatencies, 95),
      p99Ms: percentile(readLatencies, 99),
      targetP95Ms: 300,
      passed: failures === 0 && percentile(readLatencies, 95) <= 300,
    },
    backupRestoreDrill: {
      container: 'swhi-system-postgres-dev (postgres:16.8-alpine)',
      restoredUsers,
      restoredSessions,
      restoredPrefs,
      restoredMigrations: restoredMigs,
      passed: restoredUsers === 50 && restoredSessions === 50 && restoredPrefs === 50 && restoredMigs >= 1,
    },
  };

  console.log(JSON.stringify(report, null, 2));
  if (!report.concurrent50UsersReadBenchmark.passed || !report.backupRestoreDrill.passed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
