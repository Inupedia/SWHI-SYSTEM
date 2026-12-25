import type { QueryableDb } from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  type AiAppPolicy,
  type AiCallerId,
  type AiRole,
  type AiUpdateAppPolicy,
} from '@swhi/system-contracts';

interface PolicyRow {
  app_id: AiCallerId;
  label: string;
  description: string;
  enabled: boolean;
  allowed_roles: unknown;
  max_model_calls_per_task: number | string;
  max_tokens_per_task: number | string;
  soft_tokens_per_task: number | string;
  daily_token_limit: number | string;
  deadline_minutes: number | string;
  on_budget_exceeded: 'pause_for_approval' | 'fail';
  updated_at: Date | string | null;
}

export const DEFAULT_AI_APP_POLICIES: readonly AiAppPolicy[] = [
  {
    appId: 'factory.workspace',
    label: '应用工厂 (App Factory)',
    description: '三阶段应用设计、代码生成与双浏览器视觉验收沙箱',
    enabled: true,
    allowedRoles: ['chat', 'reasoning', 'vision', 'structured'],
    maxModelCallsPerTask: 0,
    maxTokensPerTask: 0,
    softTokensPerTask: 0,
    dailyTokenLimit: 0,
    deadlineMinutes: 0,
    onBudgetExceeded: 'pause_for_approval',
    updatedAt: null,
  },
  {
    appId: 'system.spotlight',
    label: '全局搜索 (Spotlight ⌘K)',
    description: '系统级瞬时自然语言意图解析与跨应用草稿动作路由',
    enabled: false,
    allowedRoles: ['chat', 'structured'],
    maxModelCallsPerTask: 5,
    maxTokensPerTask: 64_000,
    softTokensPerTask: 0,
    dailyTokenLimit: 0,
    deadlineMinutes: 2,
    onBudgetExceeded: 'fail',
    updatedAt: null,
  },
  {
    appId: 'system.message',
    label: '即时通讯 (Message)',
    description: '私聊数字助手与项目群 @智能体 多轮协同及操作审批卡',
    enabled: false,
    allowedRoles: ['chat', 'reasoning', 'vision', 'structured'],
    maxModelCallsPerTask: 20,
    maxTokensPerTask: 500_000,
    softTokensPerTask: 0,
    dailyTokenLimit: 0,
    deadlineMinutes: 5,
    onBudgetExceeded: 'fail',
    updatedAt: null,
  },
  {
    appId: 'production.management',
    label: '生产项目管理',
    description: '项目计划摘要、校审意见预填与提资合规辅助',
    enabled: false,
    allowedRoles: ['chat', 'structured'],
    maxModelCallsPerTask: 20,
    maxTokensPerTask: 500_000,
    softTokensPerTask: 0,
    dailyTokenLimit: 0,
    deadlineMinutes: 5,
    onBudgetExceeded: 'fail',
    updatedAt: null,
  },
  {
    appId: 'files.workspace',
    label: '文件资源中心',
    description: '工程文档、规范与图纸元数据摘要提炼',
    enabled: false,
    allowedRoles: ['chat', 'vision', 'structured'],
    maxModelCallsPerTask: 20,
    maxTokensPerTask: 500_000,
    softTokensPerTask: 0,
    dailyTokenLimit: 0,
    deadlineMinutes: 5,
    onBudgetExceeded: 'fail',
    updatedAt: null,
  },
];

function parseRoles(raw: unknown): AiRole[] {
  if (!Array.isArray(raw)) return ['chat', 'reasoning', 'vision', 'structured'];
  const valid = raw.filter(
    (r): r is AiRole => r === 'chat' || r === 'reasoning' || r === 'vision' || r === 'structured'
  );
  return valid.length > 0 ? valid : ['chat'];
}

function rowToPolicy(row: PolicyRow): AiAppPolicy {
  return {
    appId: row.app_id,
    label: row.label,
    description: row.description ?? '',
    enabled: Boolean(row.enabled),
    allowedRoles: parseRoles(row.allowed_roles),
    maxModelCallsPerTask: Math.max(0, Number(row.max_model_calls_per_task) || 0),
    maxTokensPerTask: Math.max(0, Number(row.max_tokens_per_task) || 0),
    softTokensPerTask: Math.max(0, Number(row.soft_tokens_per_task) || 0),
    dailyTokenLimit: Math.max(0, Number(row.daily_token_limit) || 0),
    deadlineMinutes: Math.max(0, Number(row.deadline_minutes) || 0),
    onBudgetExceeded: row.on_budget_exceeded === 'fail' ? 'fail' : 'pause_for_approval',
    updatedAt: row.updated_at
      ? row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : new Date(row.updated_at).toISOString()
      : null,
  };
}

export async function listAiAppPolicies(db: QueryableDb): Promise<AiAppPolicy[]> {
  const { rows } = await db.query<PolicyRow>(
    `SELECT app_id, label, description, enabled, allowed_roles,
            max_model_calls_per_task, max_tokens_per_task, soft_tokens_per_task,
            daily_token_limit, deadline_minutes, on_budget_exceeded, updated_at
     FROM ai_app_policies
     ORDER BY app_id ASC`
  );
  const byId = new Map<string, AiAppPolicy>();
  for (const preset of DEFAULT_AI_APP_POLICIES) {
    byId.set(preset.appId, { ...preset });
  }
  for (const row of rows) {
    byId.set(row.app_id, rowToPolicy(row));
  }
  return Array.from(byId.values());
}

export async function getAiAppPolicy(
  db: QueryableDb,
  callerAppId: AiCallerId
): Promise<AiAppPolicy> {
  if (callerAppId === AI_WORKSPACE_APP_ID) {
    return {
      appId: AI_WORKSPACE_APP_ID,
      label: 'AI 中心调试沙盒',
      description: 'AI 中心内置模型验证与提示词调试沙盒',
      enabled: true,
      allowedRoles: ['chat', 'reasoning', 'vision', 'structured'],
      maxModelCallsPerTask: 30,
      maxTokensPerTask: 1_000_000,
      softTokensPerTask: 0,
      dailyTokenLimit: 0,
      deadlineMinutes: 10,
      onBudgetExceeded: 'fail',
      updatedAt: null,
    };
  }
  const all = await listAiAppPolicies(db);
  const found = all.find((p) => p.appId === callerAppId);
  if (found) return found;
  return {
    appId: callerAppId,
    label: callerAppId,
    description: '外部接入业务应用（默认未授权）',
    enabled: false,
    allowedRoles: ['chat'],
    maxModelCallsPerTask: 20,
    maxTokensPerTask: 200_000,
    softTokensPerTask: 0,
    dailyTokenLimit: 0,
    deadlineMinutes: 5,
    onBudgetExceeded: 'fail',
    updatedAt: null,
  };
}

export async function updateAiAppPolicy(
  db: QueryableDb,
  appId: AiCallerId,
  patch: AiUpdateAppPolicy
): Promise<AiAppPolicy> {
  const existing = await getAiAppPolicy(db, appId);
  const roles = patch.allowedRoles ?? existing.allowedRoles;
  const { rows } = await db.query<PolicyRow>(
    `INSERT INTO ai_app_policies (
       app_id, label, description, enabled, allowed_roles,
       max_model_calls_per_task, max_tokens_per_task, soft_tokens_per_task,
       daily_token_limit, deadline_minutes, on_budget_exceeded, updated_at
     ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, now())
     ON CONFLICT (app_id) DO UPDATE SET
       enabled = EXCLUDED.enabled,
       allowed_roles = EXCLUDED.allowed_roles,
       max_model_calls_per_task = EXCLUDED.max_model_calls_per_task,
       max_tokens_per_task = EXCLUDED.max_tokens_per_task,
       soft_tokens_per_task = EXCLUDED.soft_tokens_per_task,
       daily_token_limit = EXCLUDED.daily_token_limit,
       deadline_minutes = EXCLUDED.deadline_minutes,
       on_budget_exceeded = EXCLUDED.on_budget_exceeded,
       updated_at = now()
     RETURNING app_id, label, description, enabled, allowed_roles,
               max_model_calls_per_task, max_tokens_per_task, soft_tokens_per_task,
               daily_token_limit, deadline_minutes, on_budget_exceeded, updated_at`,
    [
      appId,
      existing.label,
      existing.description,
      patch.enabled,
      JSON.stringify(roles),
      patch.maxModelCallsPerTask,
      patch.maxTokensPerTask,
      patch.softTokensPerTask,
      patch.dailyTokenLimit,
      patch.deadlineMinutes,
      patch.onBudgetExceeded,
    ]
  );
  return rowToPolicy(rows[0]!);
}
