import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AiAgentToolStepSchema,
  AiClientActionSchema,
  AiPlanExecutionRecordSchema,
  AiToolRichOutputSchema,
  type AiAgentToolStep,
  type AiClientAction,
  type AiMutationCommitResponse,
  type AiPlanExecutionRecord,
  type AiPlanExecutionStatus,
  type AiPlaygroundMessage,
  type AiPlaygroundThread,
  type AiRole,
  type AiToolRichOutput,
} from '@swhi/system-contracts';

function parseJsonArray<T>(raw: unknown, itemParser: (val: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const item of raw) {
    const parsed = itemParser(item);
    if (parsed !== null) out.push(parsed);
  }
  return out;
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

interface PlaygroundMessageRow {
  id: string;
  thread_id: string;
  sender: 'user' | 'assistant';
  content: string;
  reasoning_content: string | null;
  model: string | null;
  total_tokens: number;
  steps?: unknown;
  outputs?: unknown;
  client_actions?: unknown;
  committed_plan_tokens?: unknown;
  plan_states?: unknown;
  budget_truncated?: boolean;
  created_at: Date | string;
}

function parsePlanStates(raw: unknown): Record<string, AiPlanExecutionRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, AiPlanExecutionRecord> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k) continue;
    const parsed = AiPlanExecutionRecordSchema.safeParse(v);
    if (parsed.success) out[k] = parsed.data;
  }
  return out;
}

function rowToPlaygroundMessage(r: PlaygroundMessageRow): AiPlaygroundMessage {
  const committedPlanTokens = parseJsonArray<string>(r.committed_plan_tokens, (v) =>
    typeof v === 'string' && v.length > 0 ? v : null
  );
  const planStates = parsePlanStates(r.plan_states);
  for (const tok of committedPlanTokens) {
    if (!planStates[tok]) {
      planStates[tok] = { status: 'succeeded' };
    }
  }
  return {
    id: r.id,
    threadId: r.thread_id,
    sender: r.sender,
    content: r.content,
    reasoningContent: r.reasoning_content,
    model: r.model,
    totalTokens: Number(r.total_tokens) || 0,
    steps: parseJsonArray<AiAgentToolStep>(r.steps, (v) => {
      const res = AiAgentToolStepSchema.safeParse(v);
      return res.success ? res.data : null;
    }),
    outputs: parseJsonArray<AiToolRichOutput>(r.outputs, (v) => {
      const res = AiToolRichOutputSchema.safeParse(v);
      return res.success ? res.data : null;
    }),
    clientActions: parseJsonArray<AiClientAction>(r.client_actions, (v) => {
      const res = AiClientActionSchema.safeParse(v);
      return res.success ? res.data : null;
    }),
    committedPlanTokens,
    planStates,
    budgetTruncated: Boolean(r.budget_truncated),
    createdAt:
      r.created_at instanceof Date ? r.created_at.toISOString() : new Date(r.created_at).toISOString(),
  };
}

export async function listPlaygroundMessages(
  db: QueryableDb,
  threadId: string
): Promise<AiPlaygroundMessage[]> {
  const { rows } = await db.query<PlaygroundMessageRow>(
    `SELECT id, thread_id, sender, content, reasoning_content, model, total_tokens,
            steps, outputs, client_actions, committed_plan_tokens, plan_states, budget_truncated, created_at
     FROM ai_playground_messages
     WHERE thread_id = $1
     ORDER BY created_at ASC`,
    [threadId]
  );
  return rows.map(rowToPlaygroundMessage);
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
    steps?: readonly AiAgentToolStep[];
    outputs?: readonly AiToolRichOutput[];
    clientActions?: readonly AiClientAction[];
    budgetTruncated?: boolean;
    dshSessionId?: string | null;
  }
): Promise<{ userMessage: AiPlaygroundMessage; assistantMessage: AiPlaygroundMessage }> {
  const userMsgId = randomUUID();
  const assistantMsgId = randomUUID();
  const t1 = new Date();
  const t2 = new Date(t1.getTime() + 1);
  const steps = [...(input.steps ?? [])];
  const outputs = [...(input.outputs ?? [])];
  const clientActions = [...(input.clientActions ?? [])];
  const budgetTruncated = Boolean(input.budgetTruncated);

  await db.query(
    `INSERT INTO ai_playground_messages (id, thread_id, sender, content, total_tokens, created_at)
     VALUES ($1, $2, 'user', $3, 0, $4)`,
    [userMsgId, input.threadId, input.userContent, t1]
  );
  await db.query(
    `INSERT INTO ai_playground_messages (
       id, thread_id, sender, content, reasoning_content, model, total_tokens,
       steps, outputs, client_actions, budget_truncated, created_at
     ) VALUES ($1, $2, 'assistant', $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11)`,
    [
      assistantMsgId,
      input.threadId,
      input.assistantContent,
      input.reasoningContent ?? null,
      input.model,
      input.totalTokens,
      JSON.stringify(steps),
      JSON.stringify(outputs),
      JSON.stringify(clientActions),
      budgetTruncated,
      t2,
    ]
  );
  await db.query(
    `UPDATE ai_playground_threads
     SET message_count = message_count + 2,
         total_tokens = total_tokens + $2,
         updated_at = $3,
         dsh_session_id = COALESCE($4, dsh_session_id)
     WHERE id = $1`,
    [input.threadId, input.totalTokens, t2, input.dshSessionId ?? null]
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
      steps: [],
      outputs: [],
      clientActions: [],
      committedPlanTokens: [],
      planStates: {},
      budgetTruncated: false,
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
      steps,
      outputs,
      clientActions,
      committedPlanTokens: [],
      planStates: {},
      budgetTruncated,
      createdAt: t2.toISOString(),
    },
  };
}

export async function applyPlaygroundPlanCommit(
  db: QueryableDb,
  params: {
    threadId: string;
    messageId: string;
    planToken: string;
    commitResult?: AiMutationCommitResponse;
    overrideStatus?: AiPlanExecutionStatus;
    overrideSummary?: string;
  }
): Promise<AiPlaygroundMessage | null> {
  const { rows } = await db.query<PlaygroundMessageRow>(
    `SELECT id, thread_id, sender, content, reasoning_content, model, total_tokens,
            steps, outputs, client_actions, committed_plan_tokens, plan_states, budget_truncated, created_at
     FROM ai_playground_messages
     WHERE id = $1 AND thread_id = $2 AND sender = 'assistant'`,
    [params.messageId, params.threadId]
  );
  const row = rows[0];
  if (!row) return null;

  const existing = rowToPlaygroundMessage(row);
  const resolvedStatus: AiPlanExecutionStatus =
    params.overrideStatus ??
    params.commitResult?.executionStatus ??
    (params.commitResult?.ok ? 'succeeded' : 'failed');
  const resolvedSummary =
    (params.overrideSummary ?? params.commitResult?.summary ?? '').slice(0, 600);
  const isCommittedDone =
    Boolean(params.commitResult?.ok) &&
    (resolvedStatus === 'succeeded' || resolvedStatus === 'partially_succeeded');

  const nextCommitted = isCommittedDone
    ? Array.from(new Set([...existing.committedPlanTokens, params.planToken]))
    : existing.committedPlanTokens.filter((t) => t !== params.planToken);

  const nextPlanStates: Record<string, AiPlanExecutionRecord> = {
    ...existing.planStates,
    [params.planToken]: {
      status: resolvedStatus,
      ...(resolvedSummary ? { summary: resolvedSummary } : {}),
      updatedAt: new Date().toISOString(),
    },
  };

  const nextOutputs =
    isCommittedDone && params.commitResult?.output
      ? [...existing.outputs, params.commitResult.output].slice(0, 12)
      : existing.outputs;
  const nextActions =
    isCommittedDone && params.commitResult && params.commitResult.clientActions.length > 0
      ? [...existing.clientActions, ...params.commitResult.clientActions].slice(0, 8)
      : existing.clientActions;

  const { rows: updated } = await db.query<PlaygroundMessageRow>(
    `UPDATE ai_playground_messages
     SET outputs = $3::jsonb,
         client_actions = $4::jsonb,
         committed_plan_tokens = $5::jsonb,
         plan_states = $6::jsonb
     WHERE id = $1 AND thread_id = $2
     RETURNING id, thread_id, sender, content, reasoning_content, model, total_tokens,
               steps, outputs, client_actions, committed_plan_tokens, plan_states, budget_truncated, created_at`,
    [
      params.messageId,
      params.threadId,
      JSON.stringify(nextOutputs),
      JSON.stringify(nextActions),
      JSON.stringify(nextCommitted),
      JSON.stringify(nextPlanStates),
    ]
  );
  return updated[0] ? rowToPlaygroundMessage(updated[0]) : null;
}
