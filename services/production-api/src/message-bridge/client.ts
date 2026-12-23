import type {
  BusinessResourceRef,
  FilePrincipalSyncRecord,
  FileRef,
  MessageCard,
  ProjectFileSpace,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { ProductionApiConfig } from '../config/env.js';
import { callFileApiJson } from '../files-bridge/oss-sync.js';

export interface EnsureProjectConversationResult {
  conversationId: string;
  created: boolean;
}

export interface PublishWorkflowCardInput {
  conversationId: string;
  senderUserId: string;
  senderLogin?: string;
  senderRoles?: readonly string[];
  senderDisplayName: string;
  cardKey: string;
  body: string;
  card: MessageCard;
  attachments?: readonly FileRef[];
  mentions?: readonly BusinessResourceRef[];
}

async function callMessageInternal<T>(
  config: ProductionApiConfig,
  path: string,
  body: unknown
): Promise<T | null> {
  const messageApi = config.messageApi;
  if (!messageApi) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${messageApi.internalUrl}${path}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${messageApi.providerToken}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function ensureProjectConversation(
  config: ProductionApiConfig,
  input: {
    projectId: string;
    title: string;
    actorUserId: string;
    memberUserIds?: readonly string[];
  }
): Promise<EnsureProjectConversationResult | null> {
  return callMessageInternal<EnsureProjectConversationResult>(
    config,
    '/api/v1/internal/conversations/ensure-project',
    {
      projectId: input.projectId,
      title: input.title,
      actorUserId: input.actorUserId,
      memberUserIds: input.memberUserIds ?? [],
    }
  );
}

export async function publishWorkflowCard(
  config: ProductionApiConfig,
  input: PublishWorkflowCardInput
): Promise<{ messageId: string } | null> {
  return callMessageInternal<{ messageId: string }>(
    config,
    '/api/v1/internal/messages/card',
    input
  );
}

export async function syncProjectPrincipalsToFileApi(
  config: ProductionApiConfig,
  memberships: readonly FilePrincipalSyncRecord[]
): Promise<boolean> {
  if (!config.fileApi || memberships.length === 0) return false;
  const res = await callFileApiJson<{ ok: boolean }>(
    config.fileApi,
    '/api/v1/internal/principals/sync',
    {
      method: 'POST',
      body: { memberships },
    }
  ).catch(() => null);
  return Boolean(res?.ok);
}

export async function ensureProjectWorkspaceLinks(params: {
  pool: Pool;
  config: ProductionApiConfig;
  actor: { id: string; login: string; displayName: string; roles: readonly string[] };
  project: {
    id: string;
    code: string;
    name: string;
    conversationId?: string | null;
    fileSpaceRootId?: string | null;
  };
  memberUserIds?: readonly string[];
}): Promise<{ conversationId: string | null; fileSpaceRootId: string | null }> {
  const { pool, config, actor, project, memberUserIds } = params;
  let conversationId = project.conversationId ?? null;
  let fileSpaceRootId = project.fileSpaceRootId ?? null;

  const [fileSpaceRes, convRes] = await Promise.all([
    config.fileApi
      ? callFileApiJson<ProjectFileSpace>(config.fileApi, '/api/v1/internal/project-spaces/ensure', {
          method: 'POST',
          body: {
            projectId: project.id,
            projectName: project.name,
            projectCode: project.code,
            actorUserId: actor.id,
            actorLogin: actor.login,
            actorRoles: actor.roles,
            ...(memberUserIds && memberUserIds.length > 0 ? { memberUserIds } : {}),
          },
        }).catch(() => null)
      : Promise.resolve(null),
    ensureProjectConversation(config, {
      projectId: project.id,
      title: `${project.name} · 协同群`,
      actorUserId: actor.id,
      memberUserIds,
    }),
  ]);

  if (fileSpaceRes && fileSpaceRes.ok && fileSpaceRes.data.rootNodeId) {
    fileSpaceRootId = fileSpaceRes.data.rootNodeId;
  }
  if (convRes?.conversationId) {
    conversationId = convRes.conversationId;
  }

  if (conversationId !== (project.conversationId ?? null) || fileSpaceRootId !== (project.fileSpaceRootId ?? null)) {
    await pool.query(
      `UPDATE pm_projects
       SET conversation_id = COALESCE($2, conversation_id),
           file_space_root_id = COALESCE($3, file_space_root_id),
           updated_at = now()
       WHERE id = $1`,
      [project.id, conversationId, fileSpaceRootId]
    );
  }

  return { conversationId, fileSpaceRootId };
}
