import type {
  AiActiveWorkspaceContext,
  AiAgentDefinition,
  AiAgentDraftTrialDiagnostics,
  AiAgentDraftTrialInput,
  AiAgentRunResponse,
  AiEffectivePermissionPreviewRequest,
  AiEffectivePermissionPreviewResponse,
  AiExportSkillMarkdownResponse,
  AiImportSkillMarkdown,
  AiSkillDefinition,
  AiSkillSummary,
  AiUpsertAgent,
  AiUpsertSkill,
  AiVersionSnapshotItem,
  AppAiToolDescriptor,
} from '@swhi/system-contracts';
import { aiHttpClient } from './api';

export async function fetchMyAuthorizedToolsApi(): Promise<AppAiToolDescriptor[]> {
  const res = await aiHttpClient.requestJson<{ items: AppAiToolDescriptor[] }>(
    '/api/v1/ai/tools',
    { method: 'GET' }
  );
  return res.items;
}

export async function fetchAiSkillsApi(): Promise<AiSkillSummary[]> {
  const res = await aiHttpClient.requestJson<{ items: AiSkillSummary[] }>(
    '/api/v1/ai/skills',
    { method: 'GET' }
  );
  return res.items;
}

export async function fetchAiSkillDetailApi(slug: string): Promise<AiSkillDefinition> {
  return aiHttpClient.requestJson(`/api/v1/ai/skills/${encodeURIComponent(slug)}`, {
    method: 'GET',
  });
}

export async function exportAiSkillMarkdownApi(
  slug: string
): Promise<AiExportSkillMarkdownResponse> {
  return aiHttpClient.requestJson(`/api/v1/ai/skills/${encodeURIComponent(slug)}/export`, {
    method: 'GET',
  });
}

export async function fetchAiSkillVersionsApi(slug: string): Promise<AiVersionSnapshotItem[]> {
  const res = await aiHttpClient.requestJson<{ items: AiVersionSnapshotItem[] }>(
    `/api/v1/ai/skills/${encodeURIComponent(slug)}/versions`,
    { method: 'GET' }
  );
  return res.items;
}

export async function upsertMyPersonalSkillApi(
  input: AiUpsertSkill
): Promise<AiSkillDefinition> {
  return aiHttpClient.requestJson('/api/v1/ai/my/skills', {
    method: 'POST',
    body: input,
  });
}

export async function importMyPersonalSkillMarkdownApi(
  input: AiImportSkillMarkdown
): Promise<AiSkillDefinition> {
  return aiHttpClient.requestJson('/api/v1/ai/my/skills/import', {
    method: 'POST',
    body: input,
  });
}

export async function rollbackMyPersonalSkillApi(
  slug: string,
  targetVersion: number
): Promise<AiSkillDefinition> {
  return aiHttpClient.requestJson(
    `/api/v1/ai/my/skills/${encodeURIComponent(slug)}/rollback`,
    {
      method: 'POST',
      body: { targetVersion },
    }
  );
}

export async function deleteMyPersonalSkillApi(slug: string): Promise<void> {
  await aiHttpClient.requestJson(`/api/v1/ai/my/skills/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminSkillsApi(): Promise<AiSkillDefinition[]> {
  const res = await aiHttpClient.requestJson<{ items: AiSkillDefinition[] }>(
    '/api/v1/ai/admin/skills',
    { method: 'GET' }
  );
  return res.items;
}

export async function upsertAdminSkillApi(input: AiUpsertSkill): Promise<AiSkillDefinition> {
  return aiHttpClient.requestJson('/api/v1/ai/admin/skills', {
    method: 'POST',
    body: input,
  });
}

export async function importAdminSkillMarkdownApi(
  input: AiImportSkillMarkdown
): Promise<AiSkillDefinition> {
  return aiHttpClient.requestJson('/api/v1/ai/admin/skills/import', {
    method: 'POST',
    body: input,
  });
}

export async function rollbackAdminSkillApi(
  slug: string,
  targetVersion: number
): Promise<AiSkillDefinition> {
  return aiHttpClient.requestJson(
    `/api/v1/ai/admin/skills/${encodeURIComponent(slug)}/rollback`,
    {
      method: 'POST',
      body: { targetVersion },
    }
  );
}

export async function decideAdminSkillPromotionApi(
  slug: string,
  decision: 'approve' | 'reject',
  note?: string
): Promise<AiSkillDefinition> {
  return aiHttpClient.requestJson(
    `/api/v1/ai/admin/skills/${encodeURIComponent(slug)}/promotion`,
    {
      method: 'POST',
      body: { decision, ...(note ? { note } : {}) },
    }
  );
}

export async function deleteAdminSkillApi(slug: string): Promise<void> {
  await aiHttpClient.requestJson(`/api/v1/ai/admin/skills/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
  });
}

export async function fetchMyPersonalAgentsApi(): Promise<AiAgentDefinition[]> {
  const res = await aiHttpClient.requestJson<{ items: AiAgentDefinition[] }>(
    '/api/v1/ai/my/agents',
    { method: 'GET' }
  );
  return res.items;
}

export async function upsertMyPersonalAgentApi(
  input: AiUpsertAgent
): Promise<AiAgentDefinition> {
  return aiHttpClient.requestJson('/api/v1/ai/my/agents', {
    method: 'POST',
    body: input,
  });
}

export async function fetchAiAgentVersionsApi(slug: string): Promise<AiVersionSnapshotItem[]> {
  const res = await aiHttpClient.requestJson<{ items: AiVersionSnapshotItem[] }>(
    `/api/v1/ai/agents/${encodeURIComponent(slug)}/versions`,
    { method: 'GET' }
  );
  return res.items;
}

export async function rollbackMyPersonalAgentApi(
  slug: string,
  targetVersion: number
): Promise<AiAgentDefinition> {
  return aiHttpClient.requestJson(
    `/api/v1/ai/my/agents/${encodeURIComponent(slug)}/rollback`,
    {
      method: 'POST',
      body: { targetVersion },
    }
  );
}

export async function deleteMyPersonalAgentApi(slug: string): Promise<void> {
  await aiHttpClient.requestJson(`/api/v1/ai/my/agents/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
  });
}

export async function rollbackAdminAgentApi(
  slug: string,
  targetVersion: number
): Promise<AiAgentDefinition> {
  return aiHttpClient.requestJson(
    `/api/v1/ai/admin/agents/${encodeURIComponent(slug)}/rollback`,
    {
      method: 'POST',
      body: { targetVersion },
    }
  );
}

export async function decideAdminAgentPromotionApi(
  slug: string,
  decision: 'approve' | 'reject',
  note?: string
): Promise<AiAgentDefinition> {
  return aiHttpClient.requestJson(
    `/api/v1/ai/admin/agents/${encodeURIComponent(slug)}/promotion`,
    {
      method: 'POST',
      body: { decision, ...(note ? { note } : {}) },
    }
  );
}

export async function previewAgentEffectivePermissionsApi(
  input: AiEffectivePermissionPreviewRequest
): Promise<AiEffectivePermissionPreviewResponse> {
  return aiHttpClient.requestJson('/api/v1/ai/agents/preview-permissions', {
    method: 'POST',
    body: input,
  });
}

export async function runAgentDraftTrialApi(input: {
  prompt: string;
  draft: AiAgentDraftTrialInput;
  activeContext?: AiActiveWorkspaceContext | null;
}): Promise<{
  run: AiAgentRunResponse;
  diagnostics: AiAgentDraftTrialDiagnostics;
}> {
  return aiHttpClient.requestJson('/api/v1/ai/agents/trial-run', {
    method: 'POST',
    body: input,
  });
}
