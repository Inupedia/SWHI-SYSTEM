import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import {
  FACTORY_MODEL_PROVIDERS,
  type ModelProvider,
  type ModelSettingsResponse,
  type RunnerModelConnection,
} from '@swhi/app-factory-contracts';

export type StoredSettingsSummary = NonNullable<ModelSettingsResponse['settings']>;

export class ModelKeyDecryptionError extends Error {
  readonly code = 'MODEL_KEY_DECRYPTION_FAILED';
  constructor(message = '模型密钥解密失败，请在模型设置中重新保存 API Key') {
    super(message);
  }
}

interface SettingsRow {
  provider: ModelProvider;
  base_url: string | null;
  model: string;
  visual_model: string;
  reasoning_model: string | null;
  encrypted_key: string;
  visual_provider: ModelProvider | null;
  visual_base_url: string | null;
  visual_encrypted_key: string | null;
  updated_at: Date;
}

export interface ResolvedModelSettingsInput {
  provider: ModelProvider;
  baseUrl: string;
  model: string;
  visualModel: string;
  reasoningModel: string | null;
  apiKey: string;
  visualConnection: {
    provider: ModelProvider;
    baseUrl: string;
    apiKey: string;
  } | null;
}

export interface DecryptedStoredSettings extends ResolvedModelSettingsInput {
  updatedAt: string;
}

function encryptionKey(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'swhi-app-factory', 'provider-settings-v1', 32));
}

function encryptSecret(secret: string, aad: string, plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

function decryptWithAad(secret: string, encoded: string, aad: string): string {
  const encrypted = Buffer.from(encoded, 'base64');
  if (encrypted.length < 29) {
    throw new ModelKeyDecryptionError();
  }
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(secret), encrypted.subarray(0, 12));
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(encrypted.subarray(12, 28));
  return Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString('utf8');
}

function decryptSecret(secret: string, encoded: string, primaryAad: string, legacyAad?: string): string {
  try {
    return decryptWithAad(secret, encoded, primaryAad);
  } catch {
    if (legacyAad && legacyAad !== primaryAad) {
      try {
        return decryptWithAad(secret, encoded, legacyAad);
      } catch {
        throw new ModelKeyDecryptionError();
      }
    }
    throw new ModelKeyDecryptionError();
  }
}

export function normalizeStoredModelBaseUrl(
  provider: ModelProvider,
  storedUrl?: string | null
): string {
  if (provider !== 'custom') return FACTORY_MODEL_PROVIDERS[provider].baseUrl;
  return storedUrl?.trim() || '';
}

export function normalizeStoredModelSettings(
  input: Omit<
    StoredSettingsSummary,
    'baseUrl' | 'reasoningModel' | 'hasApiKey' | 'visualConnection'
  > & {
    baseUrl?: string | null;
    reasoningModel?: string | null;
    hasApiKey?: boolean;
    visualConnection?: StoredSettingsSummary['visualConnection'];
  }
): StoredSettingsSummary {
  return {
    provider: input.provider,
    baseUrl: normalizeStoredModelBaseUrl(input.provider, input.baseUrl),
    model: input.model,
    visualModel: input.visualModel,
    reasoningModel: input.reasoningModel ?? null,
    hasApiKey: input.hasApiKey ?? true,
    visualConnection: input.visualConnection ?? null,
    updatedAt: input.updatedAt,
  };
}

function toSummary(row: SettingsRow): StoredSettingsSummary {
  const visualBaseUrl = row.visual_provider
    ? normalizeStoredModelBaseUrl(row.visual_provider, row.visual_base_url)
    : '';
  return normalizeStoredModelSettings({
    provider: row.provider,
    baseUrl: row.base_url,
    model: row.model,
    visualModel: row.visual_model,
    reasoningModel: row.reasoning_model ?? null,
    hasApiKey: Boolean(row.encrypted_key),
    visualConnection:
      row.visual_provider && visualBaseUrl && row.visual_encrypted_key
        ? {
            provider: row.visual_provider,
            baseUrl: visualBaseUrl,
            hasApiKey: true,
          }
        : null,
    updatedAt: row.updated_at.toISOString(),
  });
}

interface LegacySettingsRow {
  provider: ModelProvider;
  model: string;
  visual_model: string;
  encrypted_key: string;
  updated_at: Date;
}

function isUndefinedColumnError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === '42703');
}

function legacyToFullRow(row: LegacySettingsRow): SettingsRow {
  return {
    provider: row.provider,
    base_url: null,
    model: row.model,
    visual_model: row.visual_model,
    reasoning_model: null,
    encrypted_key: row.encrypted_key,
    visual_provider: null,
    visual_base_url: null,
    visual_encrypted_key: null,
    updated_at: row.updated_at,
  };
}

const SELECT_COLUMNS = `provider, base_url, model, visual_model, reasoning_model,
  encrypted_key, visual_provider, visual_base_url, visual_encrypted_key, updated_at`;

const LEGACY_SELECT_COLUMNS = `provider, model, visual_model, encrypted_key, updated_at`;

async function querySettingsRow(pool: Pool): Promise<SettingsRow | null> {
  try {
    const {
      rows: [row],
    } = await pool.query<SettingsRow>(`SELECT ${SELECT_COLUMNS} FROM factory_model_settings WHERE singleton`);
    return row ?? null;
  } catch (error) {
    if (!isUndefinedColumnError(error)) throw error;
    const {
      rows: [legacyRow],
    } = await pool.query<LegacySettingsRow>(`SELECT ${LEGACY_SELECT_COLUMNS} FROM factory_model_settings WHERE singleton`);
    return legacyRow ? legacyToFullRow(legacyRow) : null;
  }
}

export async function readModelSettings(pool: Pool): Promise<StoredSettingsSummary | null> {
  const row = await querySettingsRow(pool);
  return row ? toSummary(row) : null;
}

export async function readDecryptedStoredSettings(
  pool: Pool,
  secret: string
): Promise<DecryptedStoredSettings | null> {
  const row = await querySettingsRow(pool);
  if (!row) return null;
  const baseUrl = normalizeStoredModelBaseUrl(row.provider, row.base_url);
  const apiKey = decryptSecret(secret, row.encrypted_key, `${row.provider}|${baseUrl}`, row.provider);

  let visualConnection: DecryptedStoredSettings['visualConnection'] = null;
  if (row.visual_provider && row.visual_encrypted_key) {
    const visualBaseUrl = normalizeStoredModelBaseUrl(row.visual_provider, row.visual_base_url);
    if (visualBaseUrl) {
      const visualApiKey = decryptSecret(
        secret,
        row.visual_encrypted_key,
        `visual:${row.visual_provider}|${visualBaseUrl}`,
        row.visual_provider
      );
      visualConnection = {
        provider: row.visual_provider,
        baseUrl: visualBaseUrl,
        apiKey: visualApiKey,
      };
    }
  }

  return {
    provider: row.provider,
    baseUrl,
    model: row.model,
    visualModel: row.visual_model,
    reasoningModel: row.reasoning_model ?? null,
    apiKey,
    visualConnection,
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function saveModelSettings(
  pool: Pool,
  secret: string,
  settings: ResolvedModelSettingsInput
): Promise<StoredSettingsSummary> {
  const encryptedPrimary = encryptSecret(secret, `${settings.provider}|${settings.baseUrl}`, settings.apiKey);
  const encryptedVisual = settings.visualConnection
    ? encryptSecret(
        secret,
        `visual:${settings.visualConnection.provider}|${settings.visualConnection.baseUrl}`,
        settings.visualConnection.apiKey
      )
    : null;

  try {
    const {
      rows: [row],
    } = await pool.query<SettingsRow>(
      `INSERT INTO factory_model_settings (
         provider, base_url, model, visual_model, reasoning_model, encrypted_key,
         visual_provider, visual_base_url, visual_encrypted_key
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (singleton) DO UPDATE SET
         provider = EXCLUDED.provider,
         base_url = EXCLUDED.base_url,
         model = EXCLUDED.model,
         visual_model = EXCLUDED.visual_model,
         reasoning_model = EXCLUDED.reasoning_model,
         encrypted_key = EXCLUDED.encrypted_key,
         visual_provider = EXCLUDED.visual_provider,
         visual_base_url = EXCLUDED.visual_base_url,
         visual_encrypted_key = EXCLUDED.visual_encrypted_key,
         updated_at = now()
       RETURNING ${SELECT_COLUMNS}`,
      [
        settings.provider,
        settings.baseUrl,
        settings.model,
        settings.visualModel,
        settings.reasoningModel,
        encryptedPrimary,
        settings.visualConnection?.provider ?? null,
        settings.visualConnection?.baseUrl ?? null,
        encryptedVisual,
      ]
    );
    return toSummary(row!);
  } catch (error) {
    if (!isUndefinedColumnError(error)) throw error;
    if (settings.provider === 'custom' || settings.reasoningModel || settings.visualConnection) {
      throw Object.assign(
        new Error('数据库尚未执行 0004_model_settings_extended.sql 迁移，暂无法保存自定义端点、推理模型或独立视觉连接，请先执行数据库迁移后重试。'),
        { statusCode: 503, code: 'MIGRATION_REQUIRED' }
      );
    }
    const {
      rows: [legacyRow],
    } = await pool.query<LegacySettingsRow>(
      `INSERT INTO factory_model_settings (provider, model, visual_model, encrypted_key)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (singleton) DO UPDATE SET
         provider = EXCLUDED.provider,
         model = EXCLUDED.model,
         visual_model = EXCLUDED.visual_model,
         encrypted_key = EXCLUDED.encrypted_key,
         updated_at = now()
       RETURNING ${LEGACY_SELECT_COLUMNS}`,
      [settings.provider, settings.model, settings.visualModel, encryptedPrimary]
    );
    return toSummary(legacyToFullRow(legacyRow!));
  }
}

export async function readRunnerModelConnection(
  pool: Pool,
  secret: string
): Promise<RunnerModelConnection | undefined> {
  const stored = await readDecryptedStoredSettings(pool, secret);
  if (!stored) return undefined;
  const connection: RunnerModelConnection = {
    connectionId: `settings:${stored.provider}:${new URL(stored.baseUrl).host}`,
    baseUrl: stored.baseUrl,
    model: stored.model,
    visualModel: stored.visualModel,
    apiKey: stored.apiKey,
  };
  if (stored.reasoningModel) {
    connection.reasoningModel = stored.reasoningModel;
  }
  if (stored.visualConnection) {
    connection.visualConnection = {
      connectionId: `settings:visual:${stored.visualConnection.provider}:${new URL(stored.visualConnection.baseUrl).host}`,
      baseUrl: stored.visualConnection.baseUrl,
      model: stored.visualModel,
      apiKey: stored.visualConnection.apiKey,
    };
  }
  return connection;
}
