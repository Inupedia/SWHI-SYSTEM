import { createDecipheriv, hkdfSync } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPgPool, runSqlMigrations } from '@swhi/service-kit';
import type { AiModelProvider } from '@swhi/system-contracts';
import { normalizeStoredBaseUrl, saveAiModelSettings } from '../models/settings.js';

const __filename = fileURLToPath(import.meta.url);
const MIGRATIONS_DIR = path.resolve(path.dirname(__filename), '../../migrations');
const AI_MIGRATION_LOCK_KEY = 21420306;

function decryptLegacyFactorySecret(
  secret: string,
  encoded: string,
  primaryAad: string,
  fallbackAad: string
): string {
  const key = Buffer.from(
    hkdfSync('sha256', secret, 'swhi-app-factory', 'provider-settings-v1', 32)
  );
  const encrypted = Buffer.from(encoded, 'base64');
  if (encrypted.length < 29) {
    throw new Error('Legacy encrypted key buffer too short');
  }
  const tryAad = (aad: string): string => {
    const decipher = createDecipheriv('aes-256-gcm', key, encrypted.subarray(0, 12));
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(encrypted.subarray(12, 28));
    return Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString(
      'utf8'
    );
  };
  try {
    return tryAad(primaryAad);
  } catch {
    return tryAad(fallbackAad);
  }
}

async function migrateLegacyFactoryModelSettingsIfEmpty(aiDatabaseUrl: string): Promise<void> {
  const legacyDbUrl = process.env.LEGACY_FACTORY_DATABASE_URL?.trim();
  const legacySecret = process.env.LEGACY_FACTORY_MODEL_SETTINGS_SECRET?.trim();
  const aiSecret = process.env.AI_MODEL_SETTINGS_SECRET?.trim();
  if (!legacyDbUrl || !legacySecret || !aiSecret) return;

  const aiPool = createPgPool(aiDatabaseUrl, {
    applicationName: '@swhi/ai-api:migrate-check',
    max: 1,
  });
  let legacyPool: ReturnType<typeof createPgPool> | null = null;
  try {
    const existing = await aiPool.query<{ cnt: string }>(
      `SELECT count(*)::text AS cnt FROM ai_model_settings`
    );
    if (Number(existing.rows[0]?.cnt ?? '0') > 0) return;

    legacyPool = createPgPool(legacyDbUrl, {
      applicationName: '@swhi/ai-api:legacy-factory-import',
      max: 1,
    });
    const legacyRes = await legacyPool
      .query<{
        provider: AiModelProvider;
        base_url: string | null;
        model: string;
        visual_model: string;
        reasoning_model: string | null;
        encrypted_key: string;
        visual_provider: AiModelProvider | null;
        visual_base_url: string | null;
        visual_encrypted_key: string | null;
      }>(
        `SELECT provider, base_url, model, visual_model, reasoning_model,
                encrypted_key, visual_provider, visual_base_url, visual_encrypted_key
         FROM factory_model_settings WHERE singleton`
      )
      .catch(() => ({ rows: [] }));

    const row = legacyRes.rows[0];
    if (!row) return;

    const baseUrl = normalizeStoredBaseUrl(row.provider, row.base_url);
    const apiKey = decryptLegacyFactorySecret(
      legacySecret,
      row.encrypted_key,
      `${row.provider}|${baseUrl}`,
      row.provider
    );

    let visualConnection: { provider: AiModelProvider; baseUrl: string; apiKey: string } | null =
      null;
    if (row.visual_provider && row.visual_encrypted_key) {
      const visBaseUrl = normalizeStoredBaseUrl(row.visual_provider, row.visual_base_url);
      if (visBaseUrl) {
        const visKey = decryptLegacyFactorySecret(
          legacySecret,
          row.visual_encrypted_key,
          `visual:${row.visual_provider}|${visBaseUrl}`,
          row.visual_provider
        );
        visualConnection = {
          provider: row.visual_provider,
          baseUrl: visBaseUrl,
          apiKey: visKey,
        };
      }
    }

    await saveAiModelSettings(aiPool, aiSecret, {
      provider: row.provider,
      baseUrl,
      model: row.model,
      visualModel: row.visual_model,
      reasoningModel: row.reasoning_model ?? null,
      apiKey,
      visualConnection,
    });
    console.log(
      `[ai-api:migrate] Imported existing model connection (${row.provider}/${row.model}) from swhi_factory into swhi_ai.`
    );
  } catch (err) {
    console.warn(
      '[ai-api:migrate] Skipped legacy factory model import:',
      err instanceof Error ? err.message : String(err)
    );
  } finally {
    if (legacyPool) await legacyPool.end().catch(() => {});
    await aiPool.end().catch(() => {});
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for @swhi/ai-api migrations');
  }
  const applied = await runSqlMigrations({
    databaseUrl,
    migrationsDir: MIGRATIONS_DIR,
    lockKey: AI_MIGRATION_LOCK_KEY,
  });
  console.log(`[ai-api:migrate] Applied ${applied.length} migration(s).`);
  await migrateLegacyFactoryModelSettingsIfEmpty(databaseUrl);
}

main().catch((err) => {
  console.error('[ai-api:migrate] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
