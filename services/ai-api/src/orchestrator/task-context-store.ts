import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AiTaskContextSchema,
  type AiActiveWorkspaceContext,
  type AiEvidenceReceipt,
  type AiTaskContext,
  type AiToolRichOutput,
} from '@swhi/system-contracts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_TASK_CONTEXT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

type ReferencedObj = NonNullable<AiActiveWorkspaceContext['referencedObjects']>[number];

interface TaskContextDbRow {
  id: string;
  owner_user_id: string;
  owner_login: string;
  source_app_id: string;
  conversation_id: string | null;
  agent_slug: string | null;
  audience_mode: 'private' | 'shared';
  query: string;
  assistant_summary: string | null;
  active_context: AiActiveWorkspaceContext | null;
  referenced_objects: ReferencedObj[] | null;
  evidence_refs: AiEvidenceReceipt[] | null;
  plan_tokens: string[] | null;
  expires_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIso(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString();
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

export function extractReferencedObjectsFromTurn(
  activeContext: AiActiveWorkspaceContext | null | undefined,
  outputs: readonly AiToolRichOutput[]
): ReferencedObj[] {
  const seen = new Set<string>();
  const collected: ReferencedObj[] = [];

  const pushRef = (ref: ReferencedObj) => {
    const key = `${ref.provider}:${ref.type}:${ref.id}:${ref.versionId ?? ''}`;
    if (seen.has(key) || collected.length >= 64) return;
    seen.add(key);
    collected.push(ref);
  };

  if (activeContext) {
    pushRef({
      v: 1,
      provider: activeContext.appId,
      type: activeContext.context.type,
      id: activeContext.context.id,
      ...(activeContext.context.label ? { label: activeContext.context.label.slice(0, 200) } : {}),
    });
    for (const pf of activeContext.pinnedFiles ?? []) {
      pushRef({
        v: 1,
        provider: 'files.workspace',
        type: 'file',
        id: pf.resourceId,
        ...(pf.revision.mode === 'pinned' ? { versionId: pf.revision.versionId } : {}),
      });
    }
    for (const existing of activeContext.referencedObjects ?? []) {
      pushRef(existing);
    }
  }

  for (const out of outputs) {
    if (out.renderer === 'file-list') {
      for (const item of out.items.slice(0, 20)) {
        pushRef({
          v: 1,
          provider: 'files.workspace',
          type: 'file',
          id: item.nodeId,
          label: item.name.slice(0, 200),
          ...(item.fileRef?.revision.mode === 'pinned'
            ? { versionId: item.fileRef.revision.versionId }
            : {}),
        });
      }
    } else if (out.renderer === 'resource-list') {
      for (const item of out.items.slice(0, 20)) {
        pushRef({
          v: 1,
          provider: item.appId || 'system.platform',
          type: 'engineering_object',
          id: item.id.slice(0, 128),
          label: item.title.slice(0, 200),
          ...(item.route ? { route: item.route.slice(0, 256) } : {}),
        });
      }
    }
  }

  return collected;
}

export async function saveAiTaskContext(
  db: QueryableDb,
  params: {
    taskId?: string;
    ownerUserId: string;
    ownerLogin: string;
    sourceAppId: string;
    conversationId?: string | null;
    agentSlug?: string | null;
    audienceMode?: 'private' | 'shared';
    query: string;
    assistantSummary?: string | null;
    activeContext: AiActiveWorkspaceContext | null;
    outputs: readonly AiToolRichOutput[];
    evidenceRefs: readonly AiEvidenceReceipt[];
    ttlMs?: number;
  }
): Promise<string | null> {
  if (!UUID_RE.test(params.ownerUserId)) return null;
  const taskId = params.taskId && UUID_RE.test(params.taskId) ? params.taskId : randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + (params.ttlMs ?? DEFAULT_TASK_CONTEXT_TTL_MS));
  const referencedObjects = extractReferencedObjectsFromTurn(params.activeContext, params.outputs);
  const planTokens = params.outputs
    .filter((o): o is Extract<AiToolRichOutput, { renderer: 'mutation-plan' }> => o.renderer === 'mutation-plan')
    .map((o) => o.planToken)
    .filter((tok): tok is string => Boolean(tok))
    .slice(0, 16);

  await db.query(
    `INSERT INTO ai_task_contexts (
       id, owner_user_id, owner_login, source_app_id, conversation_id, agent_slug,
       audience_mode, query, assistant_summary, active_context, referenced_objects,
       evidence_refs, plan_tokens, expires_at, created_at, updated_at
     ) VALUES (
       $1::uuid, $2::uuid, $3, $4, $5, $6,
       $7, $8, $9, $10::jsonb, $11::jsonb,
       $12::jsonb, $13::jsonb, $14::timestamptz, $15::timestamptz, $15::timestamptz
     )
     ON CONFLICT (id) DO UPDATE SET
       query = EXCLUDED.query,
       assistant_summary = EXCLUDED.assistant_summary,
       active_context = COALESCE(EXCLUDED.active_context, ai_task_contexts.active_context),
       referenced_objects = EXCLUDED.referenced_objects,
       evidence_refs = EXCLUDED.evidence_refs,
       plan_tokens = EXCLUDED.plan_tokens,
       expires_at = EXCLUDED.expires_at,
       updated_at = EXCLUDED.updated_at
     WHERE ai_task_contexts.owner_user_id = EXCLUDED.owner_user_id`,
    [
      taskId,
      params.ownerUserId,
      params.ownerLogin || 'user',
      params.sourceAppId,
      params.conversationId ?? null,
      params.agentSlug ?? null,
      params.audienceMode ?? 'private',
      params.query.slice(0, 8_000),
      params.assistantSummary ? params.assistantSummary.slice(0, 8_000) : null,
      params.activeContext ? JSON.stringify(params.activeContext) : null,
      JSON.stringify(referencedObjects),
      JSON.stringify(params.evidenceRefs.slice(0, 24)),
      JSON.stringify(planTokens),
      expiresAt,
      now,
    ]
  );

  return taskId;
}

export async function getAiTaskContextForOwner(
  db: QueryableDb,
  taskId: string,
  actorUserId: string,
  nowMs = Date.now()
): Promise<
  | { ok: true; context: AiTaskContext }
  | { ok: false; status: number; code: string; message: string }
> {
  if (!UUID_RE.test(taskId)) {
    return { ok: false, status: 400, code: 'INVALID_TASK_ID', message: '无效的任务上下文 ID' };
  }
  const { rows } = await db.query<TaskContextDbRow>(
    `SELECT id, owner_user_id::text AS owner_user_id, owner_login, source_app_id,
            conversation_id, agent_slug, audience_mode, query, assistant_summary,
            active_context, referenced_objects, evidence_refs, plan_tokens,
            expires_at, created_at, updated_at
     FROM ai_task_contexts
     WHERE id = $1::uuid`,
    [taskId]
  );
  const row = rows[0];
  if (!row) {
    return { ok: false, status: 404, code: 'TASK_CONTEXT_NOT_FOUND', message: '任务上下文不存在或已清理' };
  }
  if (row.owner_user_id !== actorUserId) {
    return { ok: false, status: 403, code: 'TASK_CONTEXT_FORBIDDEN', message: '仅限任务发起人本人读取该跨端任务上下文' };
  }
  const expMs = new Date(row.expires_at).getTime();
  if (Number.isFinite(expMs) && nowMs > expMs) {
    return { ok: false, status: 410, code: 'TASK_CONTEXT_EXPIRED', message: '该跨端任务上下文已过有效期，请重新发起查询' };
  }

  const parsed = AiTaskContextSchema.parse({
    taskId: row.id,
    ownerUserId: row.owner_user_id,
    ownerLogin: row.owner_login,
    sourceAppId: row.source_app_id,
    conversationId: row.conversation_id ?? null,
    agentSlug: row.agent_slug ?? null,
    audienceMode: row.audience_mode === 'shared' ? 'shared' : 'private',
    query: row.query ?? '',
    assistantSummary: row.assistant_summary ?? null,
    activeContext: row.active_context ?? null,
    referencedObjects: Array.isArray(row.referenced_objects) ? row.referenced_objects : [],
    evidenceRefs: Array.isArray(row.evidence_refs) ? row.evidence_refs : [],
    planTokens: Array.isArray(row.plan_tokens) ? row.plan_tokens : [],
    expiresAt: toIso(row.expires_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  });
  return { ok: true, context: parsed };
}
