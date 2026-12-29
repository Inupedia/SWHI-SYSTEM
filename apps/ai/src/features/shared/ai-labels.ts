import type {
  AiAgentDefinition,
  AiAgentSummary,
  AiAgentToolPolicy,
  AiBudgetExceededAction,
  AiCallerId,
  AiGovernanceScope,
  AiPublishStatus,
  AiRole,
  AppAiToolKind,
  FileRef,
  SdkActiveBusinessContext,
} from '@swhi/system-contracts';

export const CALLER_APP_LABELS: Readonly<Record<string, string>> = {
  'ai.workspace': 'AI 中心 · 个人工作台',
  'system.message': '即时通讯',
  'system.spotlight': '全局搜索（⌘K）',
  'factory.workspace': '应用工厂',
  'production.management': '生产项目管理',
  'files.workspace': '文件资源中心',
  'dev.diagnostics': '集成诊断中心',
};

export const CALLER_APP_SHORT_LABELS: Readonly<Record<string, string>> = {
  'ai.workspace': '个人工作台',
  'system.message': '即时通讯',
  'system.spotlight': '全局搜索',
  'factory.workspace': '应用工厂',
  'production.management': '生产管理',
  'files.workspace': '文件中心',
  'dev.diagnostics': '集成诊断',
};

export const AGENT_CALLER_OPTIONS: ReadonlyArray<{
  id: AiCallerId;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    id: 'ai.workspace',
    label: 'AI 中心 · 个人工作台',
    shortLabel: '个人工作台',
    hint: '允许员工在私密工作台中选用该智能体',
  },
  {
    id: 'system.message',
    label: '即时通讯',
    shortLabel: '即时通讯',
    hint: '同步至私聊专窗与群聊 @提及候选目录',
  },
  {
    id: 'system.spotlight',
    label: '全局搜索（⌘K）',
    shortLabel: '全局搜索',
    hint: '支持桌面 Spotlight 瞬时意图与多轮追问调用',
  },
  {
    id: 'production.management',
    label: '生产项目管理',
    shortLabel: '生产管理',
    hint: '允许生产管理上下文关联调用',
  },
  {
    id: 'files.workspace',
    label: '文件资源中心',
    shortLabel: '文件中心',
    hint: '允许文件资源中心上下文关联调用',
  },
];

export const AGENT_CATEGORY_LABELS: Readonly<Record<AiAgentSummary['category'], string>> = {
  general: '通用协同',
  engineering: '水利专业',
  project: '项目管理',
  document: '文档规范',
};

export const AI_ROLE_LABELS: Readonly<Record<AiRole, string>> = {
  chat: '标准对话',
  reasoning: '深度推理',
  vision: '视觉多模态',
  structured: '结构化抽取',
};

export const TOOL_POLICY_LABELS: Readonly<Record<AiAgentToolPolicy, string>> = {
  allowlist: '白名单隔离',
  all_authorized: '继承用户全部权限工具',
  none: '仅纯文本（禁用工具）',
};

export const GOVERNANCE_SCOPE_LABELS: Readonly<Record<AiGovernanceScope, string>> = {
  org: '组织级',
  personal: '个人级',
};

export const PUBLISH_STATUS_META: Readonly<
  Record<AiPublishStatus, { label: string; tone: 'success' | 'warning' | 'neutral' }>
> = {
  published: { label: '已发布', tone: 'success' },
  pending_review: { label: '待审批', tone: 'warning' },
  draft: { label: '草稿', tone: 'neutral' },
};

export const TOOL_KIND_META: Readonly<
  Record<AppAiToolKind, { label: string; tone: 'info' | 'warning' | 'brand' }>
> = {
  query: { label: '查询', tone: 'info' },
  mutation: { label: '变更确认', tone: 'warning' },
  ui_action: { label: '界面联动', tone: 'brand' },
};

export const BUDGET_EXCEEDED_LABELS: Readonly<Record<AiBudgetExceededAction, string>> = {
  pause_for_approval: '暂停待续额',
  fail: '触顶即熔断',
};

const AUDIT_ACTION_LABELS: Readonly<Record<string, string>> = {
  'model.settings.saved': '更新模型连接配置',
  'model.settings.updated': '更新模型连接配置',
  'model.settings.discovered': '拉取上游候选模型',
  'policy.updated': '调整应用准入与配额',
  'app_policy.updated': '调整应用准入与配额',
  'agent.upserted': '保存智能体编排',
  'agent.created': '新建自定义智能体',
  'agent.updated': '更新智能体编排',
  'agent.deleted': '删除自定义智能体',
  'ai.agent.upsert': '保存组织级智能体编排',
  'ai.agent.delete': '删除自定义智能体',
  'ai.agent.promotion.approve': '批准个人智能体升级为组织级',
  'ai.agent.promotion.reject': '驳回个人智能体升级申请',
  'ai.skill.upsert': '保存组织级 Skill 规程',
  'ai.skill.personal.upsert': '保存个人级 Skill 规程',
  'ai.skill.promotion.approve': '批准个人 Skill 升级为组织级',
  'ai.skill.promotion.reject': '驳回个人 Skill 升级申请',
  'lease.created': '签发任务预算租约',
  'lease.topup': '任务租约续额',
  'lease.completed': '归档任务预算租约',
  'workbench.plan.committed': '确认执行两阶段变更方案',
};

export function formatCallerAppLabel(callerAppId: string, fallbackLabel?: string): string {
  if (fallbackLabel && fallbackLabel.trim() && fallbackLabel !== callerAppId) {
    return fallbackLabel.trim();
  }
  return CALLER_APP_LABELS[callerAppId] ?? callerAppId;
}

export function formatCallerShortLabel(callerAppId: string): string {
  return CALLER_APP_SHORT_LABELS[callerAppId] ?? callerAppId;
}

export function formatAuditActionLabel(action: string): string {
  if (AUDIT_ACTION_LABELS[action]) return AUDIT_ACTION_LABELS[action]!;
  return action
    .replace(/^ai\./, '')
    .replace(/[._]/g, ' · ');
}

export function formatAuditOutcomeMeta(outcome: string): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  const normalized = outcome.trim().toLowerCase();
  if (normalized === 'success' || normalized === 'ok' || normalized === 'succeeded') {
    return { label: '成功', tone: 'success' };
  }
  if (normalized === 'budget_blocked' || normalized === 'blocked' || normalized === 'denied') {
    return { label: '已拦截', tone: 'warning' };
  }
  if (normalized === 'failed' || normalized === 'error') {
    return { label: '失败', tone: 'danger' };
  }
  return { label: outcome || '已记录', tone: 'neutral' };
}

export function formatCompactTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return '0';
  if (tokens >= 100_000_000) return `${(tokens / 100_000_000).toFixed(1).replace(/\.0$/, '')} 亿`;
  if (tokens >= 10_000) return `${(tokens / 10_000).toFixed(1).replace(/\.0$/, '')} 万`;
  return tokens.toLocaleString('zh-CN');
}

export function formatDurationCompact(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) return '—';
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  return `${(durationMs / 1000).toFixed(1)} s`;
}

export function resolveContextDeepLinkRoute(
  ctx: NonNullable<SdkActiveBusinessContext>
): string | undefined {
  const attrs = ctx.context.attributes ?? {};
  if (ctx.appId === 'files.workspace') {
    const locId = typeof attrs.locationId === 'string' ? attrs.locationId : null;
    const folderId = typeof attrs.folderId === 'string' ? attrs.folderId : null;
    if (locId && folderId) {
      return `/location/${encodeURIComponent(locId)}/folder/${encodeURIComponent(folderId)}`;
    }
    if (locId) {
      return `/location/${encodeURIComponent(locId)}`;
    }
  }
  return undefined;
}

export interface AttachedWorkbenchFile {
  key: string;
  ref: FileRef;
  label: string;
}

export function buildFileRefKey(ref: FileRef): string {
  return ref.revision.mode === 'pinned'
    ? `${ref.resourceId}:${ref.revision.versionId}`
    : `${ref.resourceId}:latest`;
}

const ATTACHMENT_MARKER_RE = /\n*\[附带文件引用\s*\((\d+)\s*项\)\]:\s*([^\n]+)\s*$/;

export function buildPromptWithFileRefs(
  rawPrompt: string,
  files: readonly AttachedWorkbenchFile[]
): string {
  const base = rawPrompt.trim() || '请读取并分析所附文件内容';
  if (files.length === 0) return base;
  const descriptors = files.map(({ ref }) =>
    ref.revision.mode === 'pinned'
      ? `nodeId=${ref.resourceId} (指定版本 versionId=${ref.revision.versionId})`
      : `nodeId=${ref.resourceId} (最新版本)`
  );
  return `${base}\n\n[附带文件引用 (${files.length} 项)]: ${descriptors.join(', ')}`;
}

export interface ParsedUserMessageAttachment {
  resourceId: string;
  versionId: string | null;
}

export function splitUserPromptAttachments(content: string): {
  cleanText: string;
  attachments: ParsedUserMessageAttachment[];
} {
  const match = ATTACHMENT_MARKER_RE.exec(content);
  if (!match) {
    return { cleanText: content, attachments: [] };
  }
  const cleanText = content.slice(0, match.index).trim();
  const rawList = match[2] ?? '';
  const attachments: ParsedUserMessageAttachment[] = [];
  const itemRe = /nodeId=([0-9a-fA-F-]{8,})(?:\s*\(指定版本\s*versionId=([0-9a-fA-F-]{8,})\)|\s*\(最新版本\))?/g;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(rawList)) !== null) {
    if (m[1]) {
      attachments.push({
        resourceId: m[1],
        versionId: m[2] ?? null,
      });
    }
  }
  return { cleanText: cleanText || '分析所附文件', attachments };
}

export type EditableAgentStarter = AiAgentDefinition['starters'][number];
