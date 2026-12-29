import { createHash } from 'node:crypto';
import { createAiInternalClient, type AiInternalClient } from '@swhi/service-kit';
import type {
  AiAgentSummary,
  BusinessResourceRef,
  MessageSegment,
} from '@swhi/system-contracts';
import type { MessageApiConfig } from '../config/env.js';

export const FALLBACK_MESSAGE_AGENTS: readonly AiAgentSummary[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    slug: 'swhi-assistant',
    name: 'SWHI 智能助手',
    description: '面向日常工程协同、跨应用资料检索、目录智能归档与无网格式转换的全能工作助手',
    category: 'general',
    role: 'chat',
    allowedAppIds: ['system.message', 'system.spotlight', 'ai.workspace'],
    toolPolicy: 'all_authorized',
    allowedToolIds: [],
    deliverables: [
      '跨应用文件与项目精准定位及一键预览',
      '目录分类归档与无网格式转换二阶段确认单',
      '个人跨应用待办汇总与页面快捷跳转',
    ],
    starters: [
      {
        title: '检索近期图纸并预览',
        prompt: '帮我找出最近 7 天更新的 CAD 图纸文件，列出空间路径并支持直接预览',
      },
      {
        title: '智能归档当前目录',
        prompt: '按文件类别（图纸/文档/表格）为当前打开目录生成整理归档预览方案',
      },
      {
        title: '汇总我的跨应用待办',
        prompt: '汇总我当前未完成的待办事项与逾期提醒',
      },
    ],
    enabled: true,
    builtIn: true,
    updatedAt: '2026-12-28T00:00:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    slug: 'hydro-review-specialist',
    name: '水利校审与提资助手',
    description: '直接读取技术报告原文、核查提资保留锁与上游升版影响，逐条输出结构化三审校审意见',
    category: 'engineering',
    role: 'reasoning',
    allowedAppIds: ['system.message', 'production.management', 'files.workspace', 'ai.workspace'],
    toolPolicy: 'allowlist',
    allowedToolIds: [],
    deliverables: [],
    starters: [
      {
        title: '逐条校审当前技术报告',
        prompt:
          '读取当前选中技术报告的正文与章节结构，按【章节定位 · 校审发现 · 缺失边界参数 · 整改建议】输出校审意见',
      },
      {
        title: '核查提资锁与上游升版影响',
        prompt: '核查当前选中文件的提资保留锁状态，以及是否存在上游设计依据已升版需复核的风险',
      },
      {
        title: '梳理本项目跨专业提资与退回意见',
        prompt: '查询当前项目的跨专业提资记录与近期校审退回意见，归纳待闭环技术问题',
      },
    ],
    enabled: true,
    builtIn: true,
    updatedAt: '2026-12-28T00:00:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    slug: 'project-pmo-copilot',
    name: '项目进度协同助理',
    description: '基于与业务系统同源的完成率口径排查滞后里程碑与逾期任务，并生成项目群催办提醒卡',
    category: 'project',
    role: 'chat',
    allowedAppIds: ['system.message', 'production.management', 'ai.workspace'],
    toolPolicy: 'allowlist',
    allowedToolIds: [],
    deliverables: [],
    starters: [
      {
        title: '诊断项目进度与滞后里程碑',
        prompt: '统计当前项目的任务完成率、待办分布，并排查是否存在滞后里程碑或待接收提资单',
      },
      {
        title: '排查逾期任务并起草项目群催办',
        prompt: '检索当前项目的逾期未完成任务，生成发送至项目协同群的进度催办提醒方案供我确认',
      },
      {
        title: '全盘在建项目健康度总览',
        prompt: '统计我参与的全部在建项目完成率与逾期任务分布，指出风险最高的项目',
      },
    ],
    enabled: true,
    builtIn: true,
    updatedAt: '2026-12-28T00:00:00.000Z',
  },
];

const BUILTIN_AGENT_LABELS: Record<string, string> = Object.fromEntries(
  FALLBACK_MESSAGE_AGENTS.map((a) => [a.slug, a.name])
);

const DEFAULT_CONTEXT_PROMPT = '请结合当前会话上下文、引用或附件内容协助分析处理。';

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeAgentSlug(rawSlug: string): string {
  const cleaned = rawSlug.trim().toLowerCase();
  return cleaned === 'default' || cleaned === '' ? 'swhi-assistant' : cleaned;
}

export function resolveAgentDisplayName(
  slug: string,
  knownAgents?: readonly Pick<AiAgentSummary, 'slug' | 'name'>[]
): string {
  const canonical = normalizeAgentSlug(slug);
  const dynamic = knownAgents?.find((a) => normalizeAgentSlug(a.slug) === canonical);
  if (dynamic?.name.trim()) return dynamic.name.trim();
  return BUILTIN_AGENT_LABELS[canonical] ?? `智能体 · ${canonical}`;
}

export function deriveAgentUserId(slug: string): string {
  const canonical = normalizeAgentSlug(slug);
  const hex = createHash('sha256').update(`swhi-agent:${canonical}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function buildAgentDirectPairKey(userId: string, slug: string): string {
  return `agent:${userId}:${normalizeAgentSlug(slug)}`;
}

export function buildMessageAiClient(
  config: MessageApiConfig,
  override?: AiInternalClient
): AiInternalClient | null {
  if (override) return override;
  if (!config.aiApi) return null;
  return createAiInternalClient({
    aiApiInternalUrl: config.aiApi.internalUrl,
    internalToken: config.aiApi.internalToken,
    callerAppId: 'system.message',
  });
}

export async function listAvailableMessageAgents(params: {
  config: MessageApiConfig;
  aiClient?: AiInternalClient;
}): Promise<AiAgentSummary[]> {
  const client = buildMessageAiClient(params.config, params.aiClient);
  if (!client || typeof client.listAgents !== 'function') {
    return [...FALLBACK_MESSAGE_AGENTS];
  }
  try {
    return await client.listAgents();
  } catch {
    return [...FALLBACK_MESSAGE_AGENTS];
  }
}

export async function resolveMessageAgentBySlug(
  slug: string,
  params: { config: MessageApiConfig; aiClient?: AiInternalClient }
): Promise<AiAgentSummary | null> {
  const canonical = normalizeAgentSlug(slug);
  const items = await listAvailableMessageAgents(params);
  return items.find((a) => normalizeAgentSlug(a.slug) === canonical) ?? null;
}

function stripAgentFromPrompt(
  bodyText: string,
  segments: readonly MessageSegment[] | null | undefined,
  targetSlug: string,
  targetLabel?: string
): string {
  if (Array.isArray(segments) && segments.length > 0) {
    const out: string[] = [];
    for (const seg of segments) {
      if (seg.kind === 'text') {
        out.push(seg.text);
      } else if (seg.kind === 'code') {
        out.push(`\n\`\`\`${seg.language ?? ''}\n${seg.code}\n\`\`\`\n`);
      } else if (
        seg.resource.type === 'agent' &&
        normalizeAgentSlug(seg.resource.id) === targetSlug
      ) {
        continue;
      } else if (seg.resource.type === 'user' || seg.resource.type === 'agent') {
        const raw = (seg.resource.label ?? seg.resource.id).trim();
        out.push(raw.startsWith('@') ? raw : `@${raw}`);
      } else {
        out.push(seg.resource.label ?? seg.resource.id);
      }
    }
    return out.join('').replace(/[ \t]{2,}/g, ' ').trim();
  }

  let next = bodyText;
  const cleanLabel = targetLabel?.replace(/^@+/, '').trim();
  if (cleanLabel) {
    next = next.replace(new RegExp(`@${escapeRegExp(cleanLabel)}\\s*`, 'gi'), ' ');
  }
  next = next.replace(
    new RegExp(`@(?:(?:agent|ai):)?${escapeRegExp(targetSlug)}\\s*`, 'gi'),
    ' '
  );
  return next.replace(/[ \t]{2,}/g, ' ').trim();
}

export interface ExtractedAgentTrigger {
  agentSlug: string;
  agentLabel?: string;
  prompt: string;
}

export function extractAgentTrigger(
  bodyText: string,
  directPairKey: string | null | undefined,
  options?: {
    mentions?: readonly BusinessResourceRef[] | null;
    segments?: readonly MessageSegment[] | null;
    knownAgents?: readonly Pick<AiAgentSummary, 'slug' | 'name'>[];
  }
): ExtractedAgentTrigger | null {
  const trimmed = bodyText.trim();
  const segmentAgentRef = options?.segments?.find(
    (s): s is Extract<MessageSegment, { kind: 'resource' }> =>
      s.kind === 'resource' && s.resource.type === 'agent'
  )?.resource;
  const mentionAgentRef =
    segmentAgentRef ?? options?.mentions?.find((m) => m.type === 'agent');

  if (mentionAgentRef) {
    const agentSlug = normalizeAgentSlug(mentionAgentRef.id);
    const cleaned = stripAgentFromPrompt(bodyText, options?.segments, agentSlug, mentionAgentRef.label);
    const label = mentionAgentRef.label?.replace(/^@+/, '').trim();
    return {
      agentSlug,
      ...(label ? { agentLabel: label } : {}),
      prompt: cleaned || DEFAULT_CONTEXT_PROMPT,
    };
  }

  if (!trimmed) return null;

  if (directPairKey && directPairKey.startsWith('agent:')) {
    const parts = directPairKey.split(':');
    return { agentSlug: normalizeAgentSlug(parts.slice(2).join(':')), prompt: trimmed };
  }

  const slugMatch = /(?:^|\s)@(?:agent|ai):([a-z][a-z0-9-]{1,63})(?=$|[\s，。！？、：；,.!?:;])/i.exec(
    trimmed
  );
  if (slugMatch) {
    const agentSlug = normalizeAgentSlug(slugMatch[1]!);
    const rest = (
      trimmed.slice(0, slugMatch.index) +
      ' ' +
      trimmed.slice(slugMatch.index + slugMatch[0].length)
    )
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
    return { agentSlug, prompt: rest || DEFAULT_CONTEXT_PROMPT };
  }

  const genericMatch = /^(?:@智能体|@智能助手|@AI|\/ai)\s+([\s\S]+)$/i.exec(trimmed);
  if (genericMatch) {
    return { agentSlug: 'swhi-assistant', prompt: genericMatch[1]!.trim() };
  }

  if (options?.knownAgents && options.knownAgents.length > 0) {
    const sorted = [...options.knownAgents].sort((a, b) => b.name.length - a.name.length);
    for (const agent of sorted) {
      const cleanName = agent.name.trim();
      if (!cleanName) continue;
      const re = new RegExp(
        `(?:^|\\s)@${escapeRegExp(cleanName)}(?=$|[\\s，。！？、：；,.!?:;])`,
        'i'
      );
      const nameMatch = re.exec(trimmed);
      if (nameMatch) {
        const rest = (
          trimmed.slice(0, nameMatch.index) +
          ' ' +
          trimmed.slice(nameMatch.index + nameMatch[0].length)
        )
          .replace(/[ \t]{2,}/g, ' ')
          .trim();
        return {
          agentSlug: normalizeAgentSlug(agent.slug),
          agentLabel: cleanName,
          prompt: rest || DEFAULT_CONTEXT_PROMPT,
        };
      }
    }
  }

  return null;
}

export interface ExtractedMultiAgentTrigger {
  coordinatorSlug: string;
  participantSlugs: string[];
  prompt: string;
}

/**
 * Detects multi-agent collaboration triggers in shared group chats:
 * - Triggered when 2 or more distinct `@agent` mentions appear in the message
 *   (structured segments/mentions, `@agent:<slug>`, or `@<AgentName>`), OR
 * - Triggered when `/team ` is explicitly used with 1+ agents.
 */
export function extractMultiAgentGroupTrigger(
  bodyText: string,
  options?: {
    mentions?: readonly BusinessResourceRef[] | null;
    segments?: readonly MessageSegment[] | null;
    knownAgents?: readonly Pick<AiAgentSummary, 'slug' | 'name'>[];
  }
): ExtractedMultiAgentTrigger | null {
  const orderedSlugs: string[] = [];
  const pushSlug = (raw: string) => {
    const norm = normalizeAgentSlug(raw);
    if (norm && !orderedSlugs.includes(norm)) {
      orderedSlugs.push(norm);
    }
  };

  for (const seg of options?.segments ?? []) {
    if (seg.kind === 'resource' && seg.resource.type === 'agent') {
      pushSlug(seg.resource.id);
    }
  }
  for (const m of options?.mentions ?? []) {
    if (m.type === 'agent') {
      pushSlug(m.id);
    }
  }

  let cleaned = bodyText;
  const slugRe = /@(?:agent|ai):([a-z][a-z0-9-]{1,63})(?=$|[\s，。！？、：；,.!?:;])/gi;
  let match: RegExpExecArray | null;
  while ((match = slugRe.exec(bodyText)) !== null) {
    pushSlug(match[1]!);
    cleaned = cleaned.replace(match[0], ' ');
  }

  if (options?.knownAgents && options.knownAgents.length > 0) {
    const sorted = [...options.knownAgents].sort((a, b) => b.name.length - a.name.length);
    for (const agent of sorted) {
      const cleanName = agent.name.trim();
      if (!cleanName) continue;
      const re = new RegExp(
        `(?:^|\\s)@${escapeRegExp(cleanName)}(?=$|[\\s，。！？、：；,.!?:;])`,
        'gi'
      );
      if (re.test(bodyText)) {
        pushSlug(agent.slug);
        cleaned = cleaned.replace(
          new RegExp(`@${escapeRegExp(cleanName)}\\s*`, 'gi'),
          ' '
        );
      }
    }
  }

  const isExplicitTeamCmd = /^\/team(?:\s+|$)/i.test(cleaned.trim());
  if (isExplicitTeamCmd) {
    cleaned = cleaned.trim().replace(/^\/team\s*/i, '');
    if (orderedSlugs.length === 0) {
      pushSlug('swhi-assistant');
    }
  }

  if (orderedSlugs.length < 2 && !isExplicitTeamCmd) {
    return null;
  }

  // Strip any structured segment agent labels from cleaned prompt
  if (Array.isArray(options?.segments) && options.segments.length > 0) {
    const textParts: string[] = [];
    for (const seg of options.segments) {
      if (seg.kind === 'text') textParts.push(seg.text);
      else if (seg.kind === 'code') textParts.push(seg.code);
      else if (seg.resource.type !== 'agent') {
        textParts.push(seg.resource.label ?? seg.resource.id);
      }
    }
    const segPrompt = textParts.join(' ').replace(/^\/team\s*/i, '').replace(/\s+/g, ' ').trim();
    if (segPrompt) cleaned = segPrompt;
  }

  const prompt = cleaned.replace(/\s+/g, ' ').trim() || DEFAULT_CONTEXT_PROMPT;
  return {
    coordinatorSlug: orderedSlugs[0]!,
    participantSlugs: orderedSlugs.slice(0, 6),
    prompt,
  };
}
