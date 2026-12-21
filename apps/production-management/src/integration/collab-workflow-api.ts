import type { FileRef } from '@swhi/system-sdk'
import { getPmWorkspaceClient } from './host-status'
import { getProductionCsrfToken, type ServerProjectItem } from './production-api'

export interface CollabWorkflowAttachment {
  ref: FileRef
  name?: string
  holdId?: string
}

export interface CollabTaskReview {
  id: string
  task_id: string
  round: number
  action: 'submit' | 'check_pass' | 'check_reject' | 'review_pass' | 'review_reject'
  actor_user_id: string
  actor_name: string
  comment: string
  attachments: CollabWorkflowAttachment[]
  batch_id: string | null
  created_at: string
}

export interface CollabWorkflowTask {
  id: string
  projectId: string
  stageId: string
  title: string
  discipline: string
  state: string
  roleLabel: string
  assigneeName: string
  assigneeLogin: string | null
  description: string
  checkerName: string | null
  reviewerName: string | null
  attachments: CollabWorkflowAttachment[]
  currentSubmissionBatchId: string | null
  dueDate: string | null
  updatedAt: string
  reviews: CollabTaskReview[]
}

export interface CollabWorkflowHandoff {
  id: string
  projectId: string
  stageId: string
  title: string
  fromDiscipline: string
  toDiscipline: string
  senderName: string
  receiverUserId: string | null
  receiverName: string
  description: string
  status: 'sent' | 'accepted' | 'rejected'
  attachments: CollabWorkflowAttachment[]
  batchId: string | null
  decisionNote: string
  decidedByName: string | null
  decidedAt: string | null
  conversationId: string | null
  messageId: string | null
  createdAt: string
}

export interface CollabWorkflowDelivery {
  id: string
  projectId: string
  stageId: string
  title: string
  summary: string
  status: 'draft' | 'archived'
  taskIds: string[]
  attachments: CollabWorkflowAttachment[]
  createdByName: string
  archivedAt: string | null
  conversationId: string | null
  messageId: string | null
  createdAt: string
}

export interface StageWorkflowSnapshot {
  project: {
    id: string
    code: string
    name: string
    type: string
    status: string
    leadName: string
    currentStageId: string
    conversationId: string | null
    fileSpaceRootId: string | null
  }
  stage: {
    id: string
    name: string
    status: string
    startDate: string
    endDate: string
  }
  tasks: CollabWorkflowTask[]
  handoffs: CollabWorkflowHandoff[]
  deliveries: CollabWorkflowDelivery[]
}

async function workflowRequest<T>(
  url: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const method = init?.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (init?.body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET') {
    const csrf = getProductionCsrfToken()
    if (csrf) headers['X-CSRF-Token'] = csrf
  }
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers,
    ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  })
  const text = await res.text()
  let parsed: Record<string, unknown> = {}
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    parsed = {}
  }
  if (!res.ok) {
    const err = parsed.error as { message?: string } | undefined
    throw new Error(err?.message ?? `请求失败 (HTTP ${res.status})`)
  }
  return parsed as T
}

export async function listCollabProjects(): Promise<ServerProjectItem[]> {
  const res = await workflowRequest<{ items: ServerProjectItem[] }>(
    '/api/v1/projects?page=1&pageSize=50&sort=updated',
  )
  return res.items
}

export async function createCollabProject(input: {
  code: string
  name: string
  type?: string
  region?: string
  basin?: string
  ownerName?: string
  stageName?: string
  description?: string
  enterpriseProjectId?: string
}): Promise<{
  project: {
    id: string
    code: string
    name: string
    currentStageId: string
    stageName: string
    conversationId: string | null
    fileSpaceRootId: string | null
  }
}> {
  return workflowRequest('/api/v1/projects', { method: 'POST', body: input })
}

export async function ensureProjectWorkspace(
  projectId: string,
): Promise<{ conversationId: string | null; fileSpaceRootId: string | null }> {
  return workflowRequest(`/api/v1/projects/${encodeURIComponent(projectId)}/ensure-workspace`, {
    method: 'POST',
    body: {},
  })
}

export async function fetchStageWorkflow(
  projectId: string,
  stageId: string,
): Promise<StageWorkflowSnapshot> {
  return workflowRequest(
    `/api/v1/projects/${encodeURIComponent(projectId)}/stages/${encodeURIComponent(stageId)}/workflow`,
  )
}

export async function createStageTask(
  projectId: string,
  stageId: string,
  input: {
    title: string
    discipline: string
    description?: string
    assigneeName?: string
    checkerName?: string
    reviewerName?: string
  },
): Promise<{ id: string; state: string }> {
  return workflowRequest(
    `/api/v1/projects/${encodeURIComponent(projectId)}/stages/${encodeURIComponent(stageId)}/tasks`,
    { method: 'POST', body: input },
  )
}

export async function submitTaskForReview(
  taskId: string,
  input: { comment: string; attachments: CollabWorkflowAttachment[] },
): Promise<{ taskId: string; state: string; round: number }> {
  return workflowRequest(`/api/v1/tasks/${encodeURIComponent(taskId)}/submit-review`, {
    method: 'POST',
    body: input,
  })
}

export async function decideTaskReview(
  taskId: string,
  input: { stage: 'check' | 'review'; decision: 'pass' | 'reject'; comment: string },
): Promise<{ taskId: string; state: string }> {
  return workflowRequest(`/api/v1/tasks/${encodeURIComponent(taskId)}/review-decision`, {
    method: 'POST',
    body: input,
  })
}

export async function createStageHandoff(
  projectId: string,
  stageId: string,
  input: {
    title: string
    fromDiscipline: string
    toDiscipline: string
    receiverName: string
    description: string
    attachments: CollabWorkflowAttachment[]
  },
): Promise<{ id: string; status: string; conversationId: string | null; messageId: string | null }> {
  return workflowRequest(
    `/api/v1/projects/${encodeURIComponent(projectId)}/stages/${encodeURIComponent(stageId)}/handoffs`,
    { method: 'POST', body: input },
  )
}

export async function decideStageHandoff(
  handoffId: string,
  input: { decision: 'accepted' | 'rejected'; note: string },
): Promise<{ id: string; status: string }> {
  return workflowRequest(`/api/v1/handoffs/${encodeURIComponent(handoffId)}/decide`, {
    method: 'POST',
    body: input,
  })
}

export async function createStageDelivery(
  projectId: string,
  stageId: string,
  input: {
    title: string
    summary: string
    taskIds: string[]
    attachments: CollabWorkflowAttachment[]
    archiveNow: boolean
  },
): Promise<{ id: string; status: string; fileCount: number }> {
  return workflowRequest(
    `/api/v1/projects/${encodeURIComponent(projectId)}/stages/${encodeURIComponent(stageId)}/deliveries`,
    { method: 'POST', body: input },
  )
}

export async function openSystemApp(appId: string, route?: string): Promise<boolean> {
  const client = getPmWorkspaceClient()
  if (!client) return false
  await client.navigation.openApp({ appId, ...(route ? { route } : {}) })
  return true
}
