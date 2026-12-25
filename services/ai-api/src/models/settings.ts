import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AI_MODEL_PROVIDERS,
  type AiModelProvider,
  type AiRole,
  type AiStoredModelSettings,
} from '@swhi/system-contracts';
import type { AiApiConfig } from '../config/env.js';

export class ModelKeyDecryptionError extends Error {
  readonly code = 'MODEL_KEY_DECRYPTION_FAILED';
  constructor(message = '模型密钥解密失败，请在 AI 中心重新保存 API Key') {
    super(message);
  }
}

interface SettingsRow {
  provider: AiModelProvider;
  base_url: string | null;
  model: string;
  visual_model: string;
  reasoning_model: string | null;
  encrypted_key: string;
  visual_provider: AiModelProvider | null;
  visual_base_url: string | null;
  visual_encrypted_key: string | null;
  updated_at: Date | string;
}

export interface ResolvedAiModelSettingsInput {
  provider: AiModelProvider;
  baseUrl: string;
  model: string;
  visualModel: string;
  reasoningModel: string | null;
  apiKey: string;
  visualConnection: {
    provider: AiModelProvider;
    baseUrl: string;
    apiKey: string;
  } | null;
}

export interface DecryptedAiModelSettings extends ResolvedAiModelSettingsInput {
  connectionId: string;
  supportsVision: boolean;
  supportsReasoning: boolean;
  updatedAt: string;
}

function encryptionKey(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'swhi-ai-platform', 'provider-settings-v1', 32));
}

export function encryptAiSecret(secret: string, aad: string, plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

export function decryptAiSecret(secret: string, encoded: string, aad: string): string {
  try {
    const encrypted = Buffer.from(encoded, 'base64');
    if (encrypted.length < 29) throw new ModelKeyDecryptionError();
    const decipher = createDecipheriv(
      'aes-256-gcm',
      encryptionKey(secret),
      encrypted.subarray(0, 12)
    );
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(encrypted.subarray(12, 28));
    return Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString(
      'utf8'
    );
  } catch {
    throw new ModelKeyDecryptionError();
  }
}

export function normalizeStoredBaseUrl(provider: AiModelProvider, storedUrl?: string | null): string {
  if (provider !== 'custom') return AI_MODEL_PROVIDERS[provider].baseUrl;
  return storedUrl?.trim() || '';
}

function computeSupportsVision(
  provider: AiModelProvider,
  hasSeparateVisual: boolean,
  visualProvider?: AiModelProvider | null
): boolean {
  if (hasSeparateVisual && visualProvider) {
    return AI_MODEL_PROVIDERS[visualProvider].supportsVision;
  }
  return AI_MODEL_PROVIDERS[provider].supportsVision;
}

const SELECT_COLUMNS = `provider, base_url, model, visual_model, reasoning_model,
  encrypted_key, visual_provider, visual_base_url, visual_encrypted_key, updated_at`;

export async function readAiModelSettingsSummary(
  db: QueryableDb,
  config?: AiApiConfig
): Promise<AiStoredModelSettings | null> {
  const { rows } = await db.query<SettingsRow>(
    `SELECT ${SELECT_COLUMNS} FROM ai_model_settings WHERE singleton`
  );
  const row = rows[0];
  if (row) {
    const baseUrl = normalizeStoredBaseUrl(row.provider, row.base_url);
    const visualBaseUrl = row.visual_provider
      ? normalizeStoredBaseUrl(row.visual_provider, row.visual_base_url)
      : '';
    return {
      provider: row.provider,
      baseUrl,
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
      updatedAt:
        row.updated_at instanceof Date
          ? row.updated_at.toISOString()
          : new Date(row.updated_at).toISOString(),
    };
  }

  if (config?.fallbackApiKey) {
    const baseUrl = normalizeStoredBaseUrl(config.fallbackProvider, null);
    return {
      provider: config.fallbackProvider,
      baseUrl,
      model: config.fallbackModel,
      visualModel: config.fallbackVisualModel,
      reasoningModel: config.fallbackReasoningModel,
      hasApiKey: true,
      visualConnection: null,
      updatedAt: new Date(0).toISOString(),
    };
  }

  return null;
}

export async function readDecryptedAiModelSettings(
  db: QueryableDb,
  config: AiApiConfig
): Promise<DecryptedAiModelSettings | null> {
  const { rows } = await db.query<SettingsRow>(
    `SELECT ${SELECT_COLUMNS} FROM ai_model_settings WHERE singleton`
  );
  const row = rows[0];
  if (row) {
    const baseUrl = normalizeStoredBaseUrl(row.provider, row.base_url);
    const apiKey = decryptAiSecret(
      config.modelSettingsSecret,
      row.encrypted_key,
      `${row.provider}|${baseUrl}`
    );

    let visualConnection: DecryptedAiModelSettings['visualConnection'] = null;
    if (row.visual_provider && row.visual_encrypted_key) {
      const visualBaseUrl = normalizeStoredBaseUrl(row.visual_provider, row.visual_base_url);
      if (visualBaseUrl) {
        const visualApiKey = decryptAiSecret(
          config.modelSettingsSecret,
          row.visual_encrypted_key,
          `visual:${row.visual_provider}|${visualBaseUrl}`
        );
        visualConnection = {
          provider: row.visual_provider,
          baseUrl: visualBaseUrl,
          apiKey: visualApiKey,
        };
      }
    }

    const host = new URL(baseUrl).host;
    return {
      connectionId: `ai:${row.provider}:${host}`,
      provider: row.provider,
      baseUrl,
      model: row.model,
      visualModel: row.visual_model,
      reasoningModel: row.reasoning_model ?? null,
      apiKey,
      visualConnection,
      supportsVision: computeSupportsVision(
        row.provider,
        Boolean(visualConnection),
        visualConnection?.provider
      ),
      supportsReasoning: true,
      updatedAt:
        row.updated_at instanceof Date
          ? row.updated_at.toISOString()
          : new Date(row.updated_at).toISOString(),
    };
  }

  if (config.fallbackApiKey) {
    const baseUrl = normalizeStoredBaseUrl(config.fallbackProvider, null);
    const host = new URL(baseUrl).host;
    return {
      connectionId: `ai:env:${config.fallbackProvider}:${host}`,
      provider: config.fallbackProvider,
      baseUrl,
      model: config.fallbackModel,
      visualModel: config.fallbackVisualModel,
      reasoningModel: config.fallbackReasoningModel,
      apiKey: config.fallbackApiKey,
      visualConnection: null,
      supportsVision: AI_MODEL_PROVIDERS[config.fallbackProvider].supportsVision,
      supportsReasoning: true,
      updatedAt: new Date(0).toISOString(),
    };
  }

  return null;
}

export async function saveAiModelSettings(
  db: QueryableDb,
  secret: string,
  settings: ResolvedAiModelSettingsInput
): Promise<AiStoredModelSettings> {
  const encryptedPrimary = encryptAiSecret(
    secret,
    `${settings.provider}|${settings.baseUrl}`,
    settings.apiKey
  );
  const encryptedVisual = settings.visualConnection
    ? encryptAiSecret(
        secret,
        `visual:${settings.visualConnection.provider}|${settings.visualConnection.baseUrl}`,
        settings.visualConnection.apiKey
      )
    : null;

  const { rows } = await db.query<SettingsRow>(
    `INSERT INTO ai_model_settings (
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

  const saved = rows[0]!;
  const visualBaseUrl = saved.visual_provider
    ? normalizeStoredBaseUrl(saved.visual_provider, saved.visual_base_url)
    : '';
  return {
    provider: saved.provider,
    baseUrl: normalizeStoredBaseUrl(saved.provider, saved.base_url),
    model: saved.model,
    visualModel: saved.visual_model,
    reasoningModel: saved.reasoning_model ?? null,
    hasApiKey: true,
    visualConnection:
      saved.visual_provider && visualBaseUrl && saved.visual_encrypted_key
        ? {
            provider: saved.visual_provider,
            baseUrl: visualBaseUrl,
            hasApiKey: true,
          }
        : null,
    updatedAt:
      saved.updated_at instanceof Date
        ? saved.updated_at.toISOString()
        : new Date(saved.updated_at).toISOString(),
  };
}

export function resolveRouteForRole(
  settings: DecryptedAiModelSettings,
  role: AiRole
): { provider: AiModelProvider; baseUrl: string; apiKey: string; model: string } {
  if (role === 'vision') {
    const conn = settings.visualConnection ?? settings;
    return {
      provider: conn.provider,
      baseUrl: conn.baseUrl,
      apiKey: conn.apiKey,
      model: settings.visualModel,
    };
  }
  if (role === 'reasoning') {
    return {
      provider: settings.provider,
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.reasoningModel || settings.model,
    };
  }
  return {
    provider: settings.provider,
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
  };
}
