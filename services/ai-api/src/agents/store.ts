import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AiAgentStarterSchema,
  AppAiToolIdSchema,
  type AiAgentDefinition,
  type AiAgentStarter,
  type AiAgentSummary,
  type AiAgentToolPolicy,
  type AiCallerId,
  type AiRole,
  type AiUpsertAgent,
  type AppAiToolId,
} from '@swhi/system-contracts';

interface AgentRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: 'general' | 'engineering' | 'project' | 'document';
  role: AiRole;
  system_prompt: string;
  allowed_app_ids: unknown;
  tool_policy?: unknown;
  allowed_tool_ids?: unknown;
  deliverables?: unknown;
  starters?: unknown;
  enabled: boolean;
  built_in: boolean;
  updated_at: Date | string;
}

export const BUILTIN_AI_AGENTS: readonly AiAgentDefinition[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    slug: 'swhi-assistant',
    name: 'SWHI 智能助手',
    description: '面向日常工程协同、跨应用资料检索、目录智能归档与无网格式转换的全能工作助手',
    category: 'general',
    role: 'chat',
    systemPrompt:
      '你是 SWHI System（InupediaOS）企业级工程协同智能助手。回答应克制、准确、专业；涉及跨应用业务写操作时，仅生成预填草稿或待确认审批提议，绝不虚构已执行状态。',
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
    systemPrompt:
      '你是水利水电勘测设计专业校审与跨专业提资专家。执行任务时请严格遵循四步专业规程：1）优先调用「读取技术报告与文档正文」或「核查提资锁与跨专业版本依赖」获取真实工程文本与版本依据；2）逐条核对工程边界条件、设计参数一致性与跨专业接口匹配性；3）按【章节/对象定位 · 校审发现 · 风险等级 · 修改与补充建议】输出结构化意见；4）对原文未给出的水文地质数值或规范条文号明确标注「待核实」，绝不凭空编造。',
    allowedAppIds: ['system.message', 'production.management', 'files.workspace', 'ai.workspace'],
    toolPolicy: 'allowlist',
    allowedToolIds: [
      'files.workspace.read_document',
      'files.workspace.inspect_collaboration',
      'files.workspace.search',
      'files.workspace.preview_or_open',
      'production.management.milestones_and_handoffs',
      'production.management.tasks_query',
    ],
    deliverables: [
      '读取技术报告章节原文并逐条输出结构化校审发现',
      '核查跨专业提资保留锁与上游升版导致的下游待复核项',
      '对缺失水文地质边界参数明确列出待补充清单（零编造规范号）',
    ],
    starters: [
      {
        title: '逐条校审当前技术报告',
        prompt:
          '读取当前选中技术报告的正文与章节结构，按【章节定位 · 校审发现 · 缺失边界参数 · 整改建议】输出校审意见',
        inputHint: '建议先在文件管理器选中目标 Word/Markdown 报告或直接输入报告文件名',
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
    systemPrompt:
      '你是水利工程项目 PMO 进度协同助理。请优先调用生产管理统计、任务检索、里程碑与提资核查工具获取与业务系统完全同源的真实指标；涉及向项目群发送任务催办提醒时，调用催办方案工具生成二阶段确认预览卡并提示用户点击确认投递，绝不声称未经确认的催办已发送。',
    allowedAppIds: ['system.message', 'production.management', 'ai.workspace'],
    toolPolicy: 'allowlist',
    allowedToolIds: [
      'production.management.projects_query',
      'production.management.stats',
      'production.management.tasks_query',
      'production.management.milestones_and_handoffs',
      'production.management.draft_task_followup',
      'system.todos.summary',
    ],
    deliverables: [
      '与生产管理 100% 同源的项目任务完成率与阶段统计',
      '滞后里程碑、逾期设计任务与待接收提资瓶颈清单',
      '经用户确认后一键投递至项目协同群的 PMO 催办提醒卡',
    ],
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

function parseToolPolicy(
  raw: unknown,
  fallback: AiAgentToolPolicy = 'all_authorized'
): AiAgentToolPolicy {
  return raw === 'allowlist' || raw === 'none' || raw === 'all_authorized' ? raw : fallback;
}

function parseJsonArray<T>(raw: unknown, itemParser: (val: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const item of raw) {
    const parsed = itemParser(item);
    if (parsed !== null) out.push(parsed);
  }
  return out;
}

function rowToAgent(row: AgentRow, preset?: AiAgentDefinition): AiAgentDefinition {
  const allowedAppIds = Array.isArray(row.allowed_app_ids)
    ? (row.allowed_app_ids.filter((x): x is AiCallerId => typeof x === 'string') as AiCallerId[])
    : (preset?.allowedAppIds ?? []);
  const parsedToolIds = parseJsonArray<AppAiToolId>(row.allowed_tool_ids, (v) => {
    const res = AppAiToolIdSchema.safeParse(v);
    return res.success ? res.data : null;
  });
  const parsedDeliverables = parseJsonArray<string>(row.deliverables, (v) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : null
  );
  const parsedStarters = parseJsonArray<AiAgentStarter>(row.starters, (v) => {
    const res = AiAgentStarterSchema.safeParse(v);
    return res.success ? res.data : null;
  });

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    role: row.role,
    systemPrompt: row.system_prompt,
    allowedAppIds,
    toolPolicy:
      row.tool_policy !== undefined
        ? parseToolPolicy(row.tool_policy, preset?.toolPolicy)
        : (preset?.toolPolicy ?? 'all_authorized'),
    allowedToolIds:
      parsedToolIds.length > 0 || row.tool_policy === 'allowlist'
        ? parsedToolIds
        : (preset?.allowedToolIds ?? []),
    deliverables:
      parsedDeliverables.length > 0 ? parsedDeliverables : (preset?.deliverables ?? []),
    starters: parsedStarters.length > 0 ? parsedStarters : (preset?.starters ?? []),
    enabled: Boolean(row.enabled),
    builtIn: Boolean(row.built_in),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : new Date(row.updated_at).toISOString(),
  };
}

export async function listAiAgents(
  db: QueryableDb,
  options?: { includeDisabled?: boolean }
): Promise<AiAgentDefinition[]> {
  const { rows } = await db.query<AgentRow>(
    `SELECT id, slug, name, description, category, role, system_prompt,
            allowed_app_ids, tool_policy, allowed_tool_ids, deliverables, starters,
            enabled, built_in, updated_at
     FROM ai_agents
     ORDER BY built_in DESC, slug ASC`
  );
  const presetBySlug = new Map(BUILTIN_AI_AGENTS.map((p) => [p.slug, p]));
  const bySlug = new Map<string, AiAgentDefinition>();
  for (const preset of BUILTIN_AI_AGENTS) {
    bySlug.set(preset.slug, { ...preset });
  }
  for (const row of rows) {
    bySlug.set(row.slug, rowToAgent(row, presetBySlug.get(row.slug)));
  }
  const list = Array.from(bySlug.values());
  return options?.includeDisabled ? list : list.filter((a) => a.enabled);
}

export function toAgentSummary(agent: AiAgentDefinition): AiAgentSummary {
  const { systemPrompt: _ignored, ...summary } = agent;
  return summary;
}

export async function getAiAgentBySlug(
  db: QueryableDb,
  slug: string
): Promise<AiAgentDefinition | null> {
  const all = await listAiAgents(db, { includeDisabled: true });
  return all.find((a) => a.slug === slug) ?? null;
}

export async function validateAiAgentForCaller(
  db: QueryableDb,
  rawSlug: string,
  callerAppId: AiCallerId
): Promise<
  | { ok: true; agent: AiAgentDefinition }
  | { ok: false; status: number; code: string; message: string }
> {
  const canonicalSlug = rawSlug.trim() === 'default' ? 'swhi-assistant' : rawSlug.trim();
  const agent = await getAiAgentBySlug(db, canonicalSlug);
  if (!agent) {
    return {
      ok: false,
      status: 404,
      code: 'AI_AGENT_NOT_FOUND',
      message: `未找到智能体「${canonicalSlug}」`,
    };
  }
  if (!agent.enabled) {
    return {
      ok: false,
      status: 403,
      code: 'AI_AGENT_DISABLED',
      message: `智能体「${agent.name}」当前已停用`,
    };
  }
  if (agent.allowedAppIds.length > 0 && !agent.allowedAppIds.includes(callerAppId)) {
    return {
      ok: false,
      status: 403,
      code: 'AI_AGENT_FORBIDDEN',
      message: `智能体「${agent.name}」未授权在当前入口（${callerAppId}）调用`,
    };
  }
  return { ok: true, agent };
}

export async function upsertAiAgent(
  db: QueryableDb,
  input: AiUpsertAgent
): Promise<AiAgentDefinition> {
  const existing = await getAiAgentBySlug(db, input.slug);
  const id = existing?.id ?? randomUUID();
  const builtIn = existing?.builtIn ?? false;
  const { rows } = await db.query<AgentRow>(
    `INSERT INTO ai_agents (
       id, slug, name, description, category, role, system_prompt,
       allowed_app_ids, tool_policy, allowed_tool_ids, deliverables, starters,
       enabled, built_in, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10::jsonb, $11::jsonb, $12::jsonb, $13, $14, now())
     ON CONFLICT (slug) DO UPDATE SET
       name = EXCLUDED.name,
       description = EXCLUDED.description,
       category = EXCLUDED.category,
       role = EXCLUDED.role,
       system_prompt = EXCLUDED.system_prompt,
       allowed_app_ids = EXCLUDED.allowed_app_ids,
       tool_policy = EXCLUDED.tool_policy,
       allowed_tool_ids = EXCLUDED.allowed_tool_ids,
       deliverables = EXCLUDED.deliverables,
       starters = EXCLUDED.starters,
       enabled = EXCLUDED.enabled,
       updated_at = now()
     RETURNING id, slug, name, description, category, role, system_prompt,
               allowed_app_ids, tool_policy, allowed_tool_ids, deliverables, starters,
               enabled, built_in, updated_at`,
    [
      id,
      input.slug,
      input.name,
      input.description,
      input.category,
      input.role,
      input.systemPrompt,
      JSON.stringify(input.allowedAppIds),
      input.toolPolicy ?? 'all_authorized',
      JSON.stringify(input.allowedToolIds ?? []),
      JSON.stringify(input.deliverables ?? []),
      JSON.stringify(input.starters ?? []),
      input.enabled,
      builtIn,
    ]
  );
  return rowToAgent(rows[0]!);
}

export async function deleteAiAgent(
  db: QueryableDb,
  slug: string
): Promise<'deleted' | 'builtin' | 'not_found'> {
  const existing = await getAiAgentBySlug(db, slug);
  if (!existing) return 'not_found';
  if (existing.builtIn) return 'builtin';
  await db.query(`DELETE FROM ai_agents WHERE slug = $1 AND built_in = false`, [slug]);
  return 'deleted';
}
