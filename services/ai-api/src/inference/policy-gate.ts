import type { QueryableDb } from '@swhi/service-kit';
import type { AiCallerId, AiRole } from '@swhi/system-contracts';
import type { FastifyReply } from 'fastify';
import { queryDailyTokensUsed } from '../audit/audit.js';
import { sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import {
  ModelKeyDecryptionError,
  readDecryptedAiModelSettings,
} from '../models/settings.js';
import { getAiAppPolicy } from '../policies/store.js';

export async function checkCallerPolicyAndSettings(
  db: QueryableDb,
  config: AiApiConfig,
  callerAppId: AiCallerId,
  role: AiRole,
  reply: FastifyReply,
  requestId: string
) {
  const policy = await getAiAppPolicy(db, callerAppId);
  if (!policy.enabled) {
    sendAiError(
      reply,
      403,
      'AI_APP_DISABLED',
      `应用「${policy.label}」当前尚未在 AI 中心开启准入权限`,
      requestId
    );
    return null;
  }
  if (!policy.allowedRoles.includes(role)) {
    sendAiError(
      reply,
      403,
      'AI_ROLE_NOT_ALLOWED',
      `应用「${policy.label}」未被授权使用 ${role} 模型能力`,
      requestId
    );
    return null;
  }
  if (policy.dailyTokenLimit > 0) {
    const used = await queryDailyTokensUsed(db, callerAppId);
    if (used >= policy.dailyTokenLimit) {
      sendAiError(
        reply,
        429,
        'AI_BUDGET_EXHAUSTED',
        `应用「${policy.label}」今日累计 Token 已达配额上限`,
        requestId
      );
      return null;
    }
  }
  let settings;
  try {
    settings = await readDecryptedAiModelSettings(db, config);
  } catch (error) {
    if (error instanceof ModelKeyDecryptionError) {
      sendAiError(reply, 503, 'AI_NOT_CONFIGURED', error.message, requestId);
      return null;
    }
    throw error;
  }
  if (!settings) {
    sendAiError(
      reply,
      503,
      'AI_NOT_CONFIGURED',
      'AI 中心尚未配置可用模型连接，请由管理员完成配置',
      requestId
    );
    return null;
  }
  return { policy, settings };
}
