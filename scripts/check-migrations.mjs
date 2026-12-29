import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const MIGRATION_FILE_RE = /^(\d{4})_[a-z0-9_]+\.sql$/;

/**
 * Frozen historical anomalies already recorded in live `schema_migrations` checksums
 * (cannot be renamed retroactively without breaking `runSqlMigrations` checksums).
 * Zero new duplicate prefixes, skipped numbers, or cross-DB `swhi_app` grants are allowed.
 */
const FROZEN_DUPLICATE_PREFIXES = new Map([
  [
    'message-api:0007',
    new Set([
      '0007_realtime_outbox_and_unread_counters.sql',
      '0007_visible_from_seq_and_file_grants.sql',
    ]),
  ],
  [
    'platform-api:0023',
    new Set([
      '0023_clipboard_history_and_retention.sql',
      '0023_remove_ai_static_spotlight_commands.sql',
    ]),
  ],
]);

const FROZEN_MISSING_NUMBERS = new Set(['platform-api:20']);

const FROZEN_CROSS_DB_GRANT_FILES = new Map([
  ['file-api/migrations/0021_ai_plan_item_receipts.sql', '0022_fix_ai_plan_item_receipts.sql'],
]);

export function checkServiceMigrations(rootDir = DEFAULT_ROOT) {
  const errors = [];
  const servicesDir = path.join(rootDir, 'services');
  let serviceNames = [];
  try {
    serviceNames = readdirSync(servicesDir).sort();
  } catch {
    return { ok: false, errors: [`Missing services directory: ${servicesDir}`] };
  }

  for (const service of serviceNames) {
    const migDir = path.join(servicesDir, service, 'migrations');
    try {
      if (!statSync(migDir).isDirectory()) continue;
    } catch {
      continue;
    }

    const entries = readdirSync(migDir)
      .filter((f) => !f.startsWith('.'))
      .sort();
    if (entries.length === 0) continue;

    const byPrefix = new Map();
    for (const file of entries) {
      const m = MIGRATION_FILE_RE.exec(file);
      if (!m) {
        errors.push(
          `${service}/migrations/${file}: invalid migration filename (expected NNNN_snake_case.sql)`
        );
        continue;
      }
      const prefix = m[1];
      const list = byPrefix.get(prefix) ?? [];
      list.push(file);
      byPrefix.set(prefix, list);

      if (service !== 'platform-api') {
        const relPath = `${service}/migrations/${file}`;
        const sql = readFileSync(path.join(migDir, file), 'utf8');
        if (/\bGRANT\b[\s\S]*?\bTO\s+swhi_app\b/i.test(sql)) {
          const revoker = FROZEN_CROSS_DB_GRANT_FILES.get(relPath);
          if (!revoker) {
            errors.push(
              `${relPath}: non-platform service migration must not GRANT privileges to platform role "swhi_app"`
            );
          } else if (!entries.includes(revoker)) {
            errors.push(`${relPath}: missing revoking migration ${revoker}`);
          }
        }
      }
    }

    const nums = [];
    for (const [prefix, files] of byPrefix.entries()) {
      nums.push(Number.parseInt(prefix, 10));
      if (files.length > 1) {
        const frozen = FROZEN_DUPLICATE_PREFIXES.get(`${service}:${prefix}`);
        const exactFrozenMatch =
          frozen &&
          files.length === frozen.size &&
          files.every((f) => frozen.has(f));
        if (!exactFrozenMatch) {
          errors.push(
            `${service}/migrations: duplicate migration prefix ${prefix} (${files.join(', ')})`
          );
        }
      }
    }

    nums.sort((a, b) => a - b);
    if (nums.length > 0) {
      const maxNum = nums[nums.length - 1];
      const numSet = new Set(nums);
      for (let expected = 1; expected <= maxNum; expected += 1) {
        if (!numSet.has(expected) && !FROZEN_MISSING_NUMBERS.has(`${service}:${expected}`)) {
          const padded = String(expected).padStart(4, '0');
          errors.push(`${service}/migrations: missing sequential migration number ${padded}`);
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const result = checkServiceMigrations(DEFAULT_ROOT);
  if (!result.ok) {
    console.error('[check:migrations] Migration hygiene violations found:');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log('[check:migrations] All service SQL migrations are sequential, unique, and role-isolated.');
}
