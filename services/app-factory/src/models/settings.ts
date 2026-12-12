import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import {
  FACTORY_MODEL_PROVIDERS,
  type ModelProvider,
  type ModelSettingsResponse,
  type SaveModelSettings,
} from '@swhi/app-factory-contracts';

type Settings = NonNullable<ModelSettingsResponse['settings']>;
type StoredSettings = {
  provider: ModelProvider;
  model: string;
  visual_model: string;
  updated_at: Date;
};

function encryptionKey(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'swhi-app-factory', 'provider-settings-v1', 32));
}

function toSettings(row: StoredSettings): Settings {
  return {
    provider: row.provider,
    model: row.model,
    visualModel: row.visual_model,
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function readModelSettings(pool: Pool): Promise<Settings | null> {
  const { rows: [row] } = await pool.query<StoredSettings>(
    'SELECT provider, model, visual_model, updated_at FROM factory_model_settings WHERE singleton'
  );
  return row ? toSettings(row) : null;
}

export async function saveModelSettings(pool: Pool, secret: string, settings: SaveModelSettings): Promise<Settings> {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  cipher.setAAD(Buffer.from(settings.provider));
  const ciphertext = Buffer.concat([cipher.update(settings.apiKey, 'utf8'), cipher.final()]);
  const encrypted = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
  const { rows: [row] } = await pool.query<StoredSettings>(
    `INSERT INTO factory_model_settings (provider, model, visual_model, encrypted_key)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (singleton) DO UPDATE SET provider = EXCLUDED.provider, model = EXCLUDED.model,
       visual_model = EXCLUDED.visual_model, encrypted_key = EXCLUDED.encrypted_key, updated_at = now()
     RETURNING provider, model, visual_model, updated_at`,
    [settings.provider, settings.model, settings.visualModel, encrypted]
  );
  return toSettings(row!);
}

export interface RunnerModelConnection {
  connectionId?: string;
  baseUrl: string;
  model: string;
  visualModel: string;
  reasoningModel?: string;
  apiKey: string;
}

export async function readRunnerModelConnection(pool: Pool, secret: string): Promise<RunnerModelConnection | undefined> {
  const { rows: [row] } = await pool.query<StoredSettings & { encrypted_key: string }>(
    'SELECT provider, model, visual_model, encrypted_key FROM factory_model_settings WHERE singleton'
  );
  if (!row) return;
  const encrypted = Buffer.from(row.encrypted_key, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(secret), encrypted.subarray(0, 12));
  decipher.setAAD(Buffer.from(row.provider));
  decipher.setAuthTag(encrypted.subarray(12, 28));
  const apiKey = Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString('utf8');
  return {
    connectionId: `settings:${row.provider}`,
    baseUrl: FACTORY_MODEL_PROVIDERS[row.provider].baseUrl,
    model: row.model,
    visualModel: row.visual_model,
    apiKey,
  };
}
