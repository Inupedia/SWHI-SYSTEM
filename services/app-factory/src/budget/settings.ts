import type { Pool, PoolClient } from 'pg';
import {
  BudgetPolicySchema,
  type BudgetPolicy,
  type BudgetSettingsResponse,
  type SaveBudgetSettings,
} from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';

interface BudgetRow {
  max_model_calls: number;
  max_tokens: string | number;
  soft_tokens: string | number;
  deadline_minutes: number;
  on_budget_exceeded: 'pause_for_approval' | 'fail';
  updated_at: Date;
}

function isMissingTableError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === '42P01');
}

export function envDefaultBudgetPolicy(config: AppFactoryConfig): BudgetPolicy {
  return BudgetPolicySchema.parse({
    maxModelCalls: config.maxModelCalls,
    maxTokens: config.maxTokens,
    softTokens: config.softTokens ?? 0,
    deadlineMinutes: config.deadlineMinutes,
    onBudgetExceeded: 'pause_for_approval',
    updatedAt: null,
  });
}

export async function readBudgetSettings(
  db: Pool | PoolClient,
  config: AppFactoryConfig
): Promise<BudgetSettingsResponse> {
  try {
    const res = await db.query<BudgetRow>(
      `SELECT max_model_calls, max_tokens, soft_tokens, deadline_minutes,
              on_budget_exceeded, updated_at
       FROM factory_budget_settings WHERE singleton`
    );
    const row = res.rows[0];
    if (!row) {
      return { policy: envDefaultBudgetPolicy(config), source: 'env' };
    }
    return {
      policy: BudgetPolicySchema.parse({
        maxModelCalls: Number(row.max_model_calls) || 0,
        maxTokens: Number(row.max_tokens) || 0,
        softTokens: Number(row.soft_tokens) || 0,
        deadlineMinutes: Number(row.deadline_minutes) || 0,
        onBudgetExceeded: row.on_budget_exceeded,
        updatedAt: row.updated_at.toISOString(),
      }),
      source: 'database',
    };
  } catch (error) {
    if (isMissingTableError(error)) {
      return { policy: envDefaultBudgetPolicy(config), source: 'env' };
    }
    throw error;
  }
}

export async function saveBudgetSettings(
  pool: Pool,
  input: SaveBudgetSettings
): Promise<BudgetSettingsResponse> {
  try {
    const res = await pool.query<BudgetRow>(
      `INSERT INTO factory_budget_settings (
         singleton, max_model_calls, max_tokens, soft_tokens, deadline_minutes, on_budget_exceeded
       ) VALUES (true, $1, $2, $3, $4, $5)
       ON CONFLICT (singleton) DO UPDATE SET
         max_model_calls = EXCLUDED.max_model_calls,
         max_tokens = EXCLUDED.max_tokens,
         soft_tokens = EXCLUDED.soft_tokens,
         deadline_minutes = EXCLUDED.deadline_minutes,
         on_budget_exceeded = EXCLUDED.on_budget_exceeded,
         updated_at = now()
       RETURNING max_model_calls, max_tokens, soft_tokens, deadline_minutes, on_budget_exceeded, updated_at`,
      [
        input.maxModelCalls,
        input.maxTokens,
        input.softTokens,
        input.deadlineMinutes,
        input.onBudgetExceeded,
      ]
    );
    const row = res.rows[0]!;
    return {
      policy: BudgetPolicySchema.parse({
        maxModelCalls: Number(row.max_model_calls) || 0,
        maxTokens: Number(row.max_tokens) || 0,
        softTokens: Number(row.soft_tokens) || 0,
        deadlineMinutes: Number(row.deadline_minutes) || 0,
        onBudgetExceeded: row.on_budget_exceeded,
        updatedAt: row.updated_at.toISOString(),
      }),
      source: 'database',
    };
  } catch (error) {
    if (isMissingTableError(error)) {
      throw Object.assign(
        new Error('数据库尚未执行 0005_prototype_preview_and_budget_policy.sql 迁移，请先执行数据库迁移后重试。'),
        { statusCode: 503, code: 'MIGRATION_REQUIRED' }
      );
    }
    throw error;
  }
}
