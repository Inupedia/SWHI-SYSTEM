import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import type {
  AiAgentDefinition,
  AiAgentSummary,
  AiCallerId,
  AiPlaygroundMessage,
  AiPlaygroundThread,
  AiRole,
  AiUpsertAgent,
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
  enabled: boolean;
  built_in: boolean;
  updated_at: Date | string;
}

export const BUILTIN_AI_AGENTS: readonly AiAgentDefinition[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    slug: 'swhi-assistant',
    name: 'SWHI 智能助手',
    description: '面向日常工程协同、跨应用动作唤起、会议纪要与资料检索的通用助手',
    category: 'general',
    role: 'chat',
    systemPrompt:
      '你是 SWHI System（InupediaOS）企业级工程协同智能助手。回答应克制、准确、专业；涉及跨应用业务写操作时，仅生成预填草稿或待确认审批提议，绝不虚构已执行状态。',
    allowedAppIds: ['system.message', 'system.spotlight', 'ai.workspace'],
    enabled: true,
    builtIn: true,
    updatedAt: '2026-12-25T00:00:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    slug: 'hydro-review-specialist',
    name: '水利校审与提资助手',
    description: '辅助整理跨专业提资要点、三审校审说明与技术报告结构核对',
    category: 'engineering',
    role: 'reasoning',
    systemPrompt:
      '你是水利水电勘测设计专业校审与跨专业提资辅助专家。请依据用户提供的真实工程条件与资料整理结构化要点，对缺失的边界参数明确指出待核实项，不编造水文地质数值或规范条文号。',
    allowedAppIds: ['system.message', 'production.management', 'files.workspace', 'ai.workspace'],
    enabled: true,
    builtIn: true,
    updatedAt: '2026-12-25T00:00:00.000Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    slug: 'project-pmo-copilot',
    name: '项目进度协同助理',
    description: '在项目群与生产管理之间协助汇总待办节点、识别逾期风险并起草任务催办',
    category: 'project',
    role: 'chat',
    systemPrompt:
      '你是水利工程项目 PMO 协同助理，专注于项目里程碑梳理、待办汇总与跨专业任务协调建议，保持简明条理化输出。',
    allowedAppIds: ['system.message', 'production.management', 'ai.workspace'],
    enabled: true,
    builtIn: true,
    updatedAt: '2026-12-25T00:00:00.000Z',
  },
];

function rowToAgent(row: AgentRow): AiAgentDefinition {
  const allowedAppIds = Array.isArray(row.allowed_app_ids)
    ? (row.allowed_app_ids.filter((x): x is AiCallerId => typeof x === 'string') as AiCallerId[])
    : [];
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    role: row.role,
    systemPrompt: row.system_prompt,
    allowedAppIds,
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
            allowed_app_ids, enabled, built_in, updated_at
     FROM ai_agents
     ORDER BY built_in DESC, slug ASC`
  );
  const bySlug = new Map<string, AiAgentDefinition>();
  for (const preset of BUILTIN_AI_AGENTS) {
    bySlug.set(preset.slug, { ...preset });
  }
  for (const row of rows) {
    bySlug.set(row.slug, rowToAgent(row));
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
       allowed_app_ids, enabled, built_in, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, now())
     ON CONFLICT (slug) DO UPDATE SET
       name = EXCLUDED.name,
       description = EXCLUDED.description,
       category = EXCLUDED.category,
       role = EXCLUDED.role,
       system_prompt = EXCLUDED.system_prompt,
       allowed_app_ids = EXCLUDED.allowed_app_ids,
       enabled = EXCLUDED.enabled,
       updated_at = now()
     RETURNING id, slug, name, description, category, role, system_prompt,
               allowed_app_ids, enabled, built_in, updated_at`,
    [
      id,
      input.slug,
      input.name,
      input.description,
      input.category,
      input.role,
      input.systemPrompt,
      JSON.stringify(input.allowedAppIds),
      input.enabled,
      builtIn,
    ]
  );
  return rowToAgent(rows[0]!);
}

export async function deleteAiAgent(db: QueryableDb, slug: string): Promise<'deleted' | 'builtin' | 'not_found'> {
  const existing = await getAiAgentBySlug(db, slug);
  if (!existing) return 'not_found';
  if (existing.builtIn) return 'builtin';
  await db.query(`DELETE FROM ai_agents WHERE slug = $1 AND built_in = false`, [slug]);
  return 'deleted';
}

export async function listPlaygroundThreads(
  db: QueryableDb,
  ownerUserId: string
): Promise<AiPlaygroundThread[]> {
  const { rows } = await db.query<{
    id: string;
    title: string;
    agent_slug: string | null;
    role: AiRole;
    message_count: number;
    total_tokens: number;
    updated_at: Date | string;
  }>(
    `SELECT id, title, agent_slug, role, message_count, total_tokens, updated_at
     FROM ai_playground_threads
     WHERE owner_user_id = $1
     ORDER BY updated_at DESC
     LIMIT 50`,
    [ownerUserId]
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    agentSlug: r.agent_slug,
    role: r.role,
    messageCount: Number(r.message_count) || 0,
    totalTokens: Number(r.total_tokens) || 0,
    updatedAt:
      r.updated_at instanceof Date ? r.updated_at.toISOString() : new Date(r.updated_at).toISOString(),
  }));
}

export async function createPlaygroundThread(
  db: QueryableDb,
  ownerUserId: string,
  input: { title: string; agentSlug?: string | null; role: AiRole }
): Promise<AiPlaygroundThread> {
  const id = randomUUID();
  const now = new Date();
  await db.query(
    `INSERT INTO ai_playground_threads (id, owner_user_id, title, agent_slug, role, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, ownerUserId, input.title, input.agentSlug ?? null, input.role, now]
  );
  return {
    id,
    title: input.title,
    agentSlug: input.agentSlug ?? null,
    role: input.role,
    messageCount: 0,
    totalTokens: 0,
    updatedAt: now.toISOString(),
  };
}

export async function getPlaygroundThreadForOwner(
  db: QueryableDb,
  threadId: string,
  ownerUserId: string
): Promise<AiPlaygroundThread | null> {
  const { rows } = await db.query<{
    id: string;
    title: string;
    agent_slug: string | null;
    role: AiRole;
    message_count: number;
    total_tokens: number;
    updated_at: Date | string;
  }>(
    `SELECT id, title, agent_slug, role, message_count, total_tokens, updated_at
     FROM ai_playground_threads
     WHERE id = $1 AND owner_user_id = $2`,
    [threadId, ownerUserId]
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    agentSlug: r.agent_slug,
    role: r.role,
    messageCount: Number(r.message_count) || 0,
    totalTokens: Number(r.total_tokens) || 0,
    updatedAt:
      r.updated_at instanceof Date ? r.updated_at.toISOString() : new Date(r.updated_at).toISOString(),
  };
}

export async function deletePlaygroundThread(
  db: QueryableDb,
  threadId: string,
  ownerUserId: string
): Promise<boolean> {
  const res = await db.query(
    `DELETE FROM ai_playground_threads WHERE id = $1 AND owner_user_id = $2`,
    [threadId, ownerUserId]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function listPlaygroundMessages(
  db: QueryableDb,
  threadId: string
): Promise<AiPlaygroundMessage[]> {
  const { rows } = await db.query<{
    id: string;
    thread_id: string;
    sender: 'user' | 'assistant';
    content: string;
    reasoning_content: string | null;
    model: string | null;
    total_tokens: number;
    created_at: Date | string;
  }>(
    `SELECT id, thread_id, sender, content, reasoning_content, model, total_tokens, created_at
     FROM ai_playground_messages
     WHERE thread_id = $1
     ORDER BY created_at ASC`,
    [threadId]
  );
  return rows.map((r) => ({
    id: r.id,
    threadId: r.thread_id,
    sender: r.sender,
    content: r.content,
    reasoningContent: r.reasoning_content,
    model: r.model,
    totalTokens: Number(r.total_tokens) || 0,
    createdAt:
      r.created_at instanceof Date ? r.created_at.toISOString() : new Date(r.created_at).toISOString(),
  }));
}

export async function appendPlaygroundExchange(
  db: QueryableDb,
  input: {
    threadId: string;
    userContent: string;
    assistantContent: string;
    reasoningContent?: string;
    model: string;
    totalTokens: number;
  }
): Promise<{ userMessage: AiPlaygroundMessage; assistantMessage: AiPlaygroundMessage }> {
  const userMsgId = randomUUID();
  const assistantMsgId = randomUUID();
  const t1 = new Date();
  const t2 = new Date(t1.getTime() + 1);

  await db.query(
    `INSERT INTO ai_playground_messages (id, thread_id, sender, content, total_tokens, created_at)
     VALUES ($1, $2, 'user', $3, 0, $4)`,
    [userMsgId, input.threadId, input.userContent, t1]
  );
  await db.query(
    `INSERT INTO ai_playground_messages (
       id, thread_id, sender, content, reasoning_content, model, total_tokens, created_at
     ) VALUES ($1, $2, 'assistant', $3, $4, $5, $6, $7)`,
    [
      assistantMsgId,
      input.threadId,
      input.assistantContent,
      input.reasoningContent ?? null,
      input.model,
      input.totalTokens,
      t2,
    ]
  );
  await db.query(
    `UPDATE ai_playground_threads
     SET message_count = message_count + 2,
         total_tokens = total_tokens + $2,
         updated_at = $3
     WHERE id = $1`,
    [input.threadId, input.totalTokens, t2]
  );

  return {
    userMessage: {
      id: userMsgId,
      threadId: input.threadId,
      sender: 'user',
      content: input.userContent,
      reasoningContent: null,
      model: null,
      totalTokens: 0,
      createdAt: t1.toISOString(),
    },
    assistantMessage: {
      id: assistantMsgId,
      threadId: input.threadId,
      sender: 'assistant',
      content: input.assistantContent,
      reasoningContent: input.reasoningContent ?? null,
      model: input.model,
      totalTokens: input.totalTokens,
      createdAt: t2.toISOString(),
    },
  };
}
