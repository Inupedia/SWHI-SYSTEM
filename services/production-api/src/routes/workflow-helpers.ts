import {
  FileRefSchema,
  type FileRef,
  type MessageCard,
  type MessageCardAction,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { AuthenticatedBusinessSession } from '../auth/session.js';
import type { ProductionApiConfig } from '../config/env.js';
import type { UpstreamTokenCache } from '../ext/token-cache.js';
import { commitBusinessAttachmentLinks } from '../files-bridge/commit-links.js';

export const WorkflowAttachmentInputSchema = z.object({
  ref: FileRefSchema,
  name: z.string().trim().min(1).max(255).optional(),
  holdId: z.string().uuid().optional(),
});
export type WorkflowAttachmentInput = z.infer<typeof WorkflowAttachmentInputSchema>;

export const CreateProjectBodySchema = z.object({
  code: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(160),
  type: z.string().trim().min(1).max(40).default('水库工程'),
  region: z.string().trim().min(1).max(40).default('四川'),
  basin: z.string().trim().min(1).max(40).default('长江流域'),
  ownerName: z.string().trim().min(1).max(160).default('业主单位'),
  contractRef: z.string().trim().max(120).default(''),
  stageName: z.string().trim().min(1).max(64).default('初步设计'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  description: z.string().max(2000).default(''),
  enterpriseProjectId: z.string().trim().max(128).optional(),
  memberUserIds: z.array(z.string().uuid()).max(100).default([]),
  memberLogins: z.array(z.string().trim().min(1).max(64)).max(100).default([]),
});

export const CreateTaskBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  discipline: z.string().trim().min(1).max(64).default('水工'),
  description: z.string().max(4000).default(''),
  roleLabel: z.string().trim().min(1).max(40).default('设计主办'),
  assigneeLogin: z.string().trim().max(64).optional(),
  assigneeName: z.string().trim().min(1).max(80).optional(),
  designerUserId: z.string().uuid().optional(),
  checkerUserId: z.string().uuid().optional(),
  checkerName: z.string().trim().max(80).optional(),
  reviewerUserId: z.string().uuid().optional(),
  reviewerName: z.string().trim().max(80).optional(),
  dueDate: z.string().datetime().optional(),
});

export const SubmitTaskReviewBodySchema = z.object({
  comment: z.string().max(2000).default(''),
  attachments: z.array(WorkflowAttachmentInputSchema).min(1).max(20),
});

export const ReviewDecisionBodySchema = z.object({
  stage: z.enum(['check', 'review']),
  decision: z.enum(['pass', 'reject']),
  comment: z.string().max(2000).default(''),
});

export const CreateHandoffBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  fromDiscipline: z.string().trim().min(1).max(64),
  toDiscipline: z.string().trim().min(1).max(64),
  receiverUserId: z.string().uuid().optional(),
  receiverName: z.string().trim().min(1).max(80),
  description: z.string().max(4000).default(''),
  attachments: z.array(WorkflowAttachmentInputSchema).min(1).max(20),
});

export const DecideHandoffBodySchema = z.object({
  decision: z.enum(['accepted', 'rejected']),
  note: z.string().max(2000).default(''),
});

export const CreateDeliveryBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  summary: z.string().max(4000).default(''),
  taskIds: z.array(z.string().trim().min(1).max(128)).max(100).default([]),
  attachments: z.array(WorkflowAttachmentInputSchema).max(50).default([]),
  archiveNow: z.boolean().default(true),
});

export async function commitWorkflowFiles(params: {
  pool: Pool;
  config: ProductionApiConfig;
  session: AuthenticatedBusinessSession;
  platformClient: PlatformAuthClient;
  tokenCache: UpstreamTokenCache;
  businessType: string;
  businessId: string;
  projectId: string;
  projectName: string;
  projectCode: string;
  purpose: 'reference' | 'submission';
  attachments: readonly WorkflowAttachmentInput[];
  requestId: string;
}): Promise<{ batchId: string | null; fileRefs: FileRef[] }> {
  const fileRefs = params.attachments.map((a) => a.ref);
  if (!params.config.fileApi || params.attachments.length === 0) {
    return { batchId: null, fileRefs };
  }
  await commitBusinessAttachmentLinks({
    pool: params.pool,
    config: params.config,
    fileApi: params.config.fileApi,
    session: params.session,
    platformClient: params.platformClient,
    tokenCache: params.tokenCache,
    body: {
      businessType: params.businessType,
      businessId: params.businessId,
      projectId: params.projectId,
      projectName: params.projectName,
      projectCode: params.projectCode,
      purpose: params.purpose,
      syncEnterpriseOss: false,
      attachments: params.attachments.map((a) => ({
        ref: a.ref,
        purpose: params.purpose,
        ...(a.holdId ? { holdId: a.holdId } : {}),
      })),
    },
    requestId: params.requestId,
  });
  const batchRes = await params.pool.query<{ active_batch_id: string }>(
    `SELECT active_batch_id FROM pm_submission_batches WHERE business_type = $1 AND business_id = $2`,
    [params.businessType, params.businessId]
  );
  return { batchId: batchRes.rows[0]?.active_batch_id ?? null, fileRefs };
}

export function buildProjectCreatedCard(input: {
  projectId: string;
  stageId: string;
  code: string;
  name: string;
  stageName: string;
  leadName: string;
  fileSpaceReady: boolean;
}): MessageCard {
  const actions: MessageCardAction[] = [
    {
      id: 'open-pm',
      label: '进入项目空间',
      kind: 'open_app',
      appId: 'production.management',
      route: `/projects/${encodeURIComponent(input.projectId)}/stages/${encodeURIComponent(input.stageId)}/overview`,
      primary: true,
    },
    {
      id: 'open-files',
      label: '打开项目文件',
      kind: 'open_app',
      appId: 'files.workspace',
      route: `/location/space.project`,
    },
  ];
  return {
    kind: 'project_created',
    title: `项目立项启动 · ${input.name}`,
    subtitle: `${input.code} · ${input.stageName}`,
    statusLabel: '已建档启动',
    statusTone: 'brand',
    fields: [
      { label: '设总 / 负责人', value: input.leadName },
      { label: '当前阶段', value: input.stageName },
      { label: '项目文件空间', value: input.fileSpaceReady ? '已初始化 9 类工程目录' : '待同步' },
    ],
    resourceRef: {
      v: 1,
      type: 'project',
      id: input.projectId,
      provider: 'production.management',
      projectId: input.projectId,
      label: input.name,
      route: `/projects/${encodeURIComponent(input.projectId)}/stages/${encodeURIComponent(input.stageId)}/overview`,
    },
    actions,
    updatedAt: new Date().toISOString(),
  };
}

export function buildTaskWorkflowCard(input: {
  kind: 'task_assigned' | 'review_updated';
  projectId: string;
  stageId: string;
  taskId: string;
  title: string;
  discipline: string;
  state: string;
  assigneeName: string;
  actorName: string;
  comment?: string;
  primaryFile?: FileRef;
}): MessageCard {
  const tone =
    input.state === '已完成'
      ? 'success'
      : input.state === '整改中'
        ? 'warning'
        : input.state === '校核中' || input.state === '审查中'
          ? 'brand'
          : 'neutral';
  const route = `/projects/${encodeURIComponent(input.projectId)}/stages/${encodeURIComponent(input.stageId)}/execution?task=${encodeURIComponent(input.taskId)}`;
  const actions: MessageCardAction[] = [
    {
      id: 'open-task',
      label: '前往 PM 办理',
      kind: 'open_app',
      appId: 'production.management',
      route,
      primary: true,
    },
    ...(input.primaryFile
      ? [
          {
            id: 'preview-file',
            label: '预览最新成果',
            kind: 'preview_file' as const,
            fileRef: input.primaryFile,
          },
        ]
      : []),
  ];
  return {
    kind: input.kind,
    title: input.title,
    subtitle: `${input.discipline}专业 · 设计人 ${input.assigneeName}`,
    statusLabel: input.state,
    statusTone: tone,
    fields: [
      { label: '最新动态', value: `${input.actorName} 更新状态为「${input.state}」` },
      ...(input.comment ? [{ label: '校审意见', value: input.comment.slice(0, 180) }] : []),
    ],
    resourceRef: {
      v: 1,
      type: 'task',
      id: input.taskId,
      provider: 'production.management',
      projectId: input.projectId,
      label: input.title,
      route,
    },
    actions,
    updatedAt: new Date().toISOString(),
  };
}

export function buildHandoffCard(input: {
  projectId: string;
  stageId: string;
  handoffId: string;
  title: string;
  fromDiscipline: string;
  toDiscipline: string;
  senderName: string;
  receiverName: string;
  status: 'sent' | 'accepted' | 'rejected';
  decisionNote?: string;
  primaryFile?: FileRef;
}): MessageCard {
  const statusLabel =
    input.status === 'accepted' ? '已接收' : input.status === 'rejected' ? '已退回' : '待接收';
  const statusTone =
    input.status === 'accepted' ? 'success' : input.status === 'rejected' ? 'danger' : 'warning';
  const route = `/projects/${encodeURIComponent(input.projectId)}/stages/${encodeURIComponent(input.stageId)}/collaboration?handoff=${encodeURIComponent(input.handoffId)}`;
  const actions: MessageCardAction[] = [
    {
      id: 'open-handoff',
      label: input.status === 'sent' ? '前往 PM 签收' : '查看提资详情',
      kind: 'open_app',
      appId: 'production.management',
      route,
      primary: true,
    },
    ...(input.primaryFile
      ? [
          {
            id: 'preview-handoff-file',
            label: '预览提资图纸',
            kind: 'preview_file' as const,
            fileRef: input.primaryFile,
          },
        ]
      : []),
  ];
  return {
    kind: 'handoff_updated',
    title: `跨专业提资 · ${input.title}`,
    subtitle: `${input.fromDiscipline} → ${input.toDiscipline}`,
    statusLabel,
    statusTone,
    fields: [
      { label: '提资人', value: input.senderName },
      { label: '接收人', value: input.receiverName },
      ...(input.decisionNote ? [{ label: '签收意见', value: input.decisionNote.slice(0, 180) }] : []),
    ],
    resourceRef: {
      v: 1,
      type: 'submission',
      id: input.handoffId,
      provider: 'production.management',
      projectId: input.projectId,
      label: input.title,
      route,
    },
    actions,
    updatedAt: new Date().toISOString(),
  };
}

export function buildDeliveryCard(input: {
  projectId: string;
  stageId: string;
  deliveryId: string;
  title: string;
  summary: string;
  actorName: string;
  fileCount: number;
  taskCount: number;
}): MessageCard {
  const route = `/projects/${encodeURIComponent(input.projectId)}/stages/${encodeURIComponent(input.stageId)}/closeout`;
  return {
    kind: 'delivery_archived',
    title: `成果交付归档 · ${input.title}`,
    subtitle: `共归档 ${input.taskCount} 项任务 / ${input.fileCount} 份正式成果`,
    statusLabel: '已归档',
    statusTone: 'success',
    fields: [
      { label: '归档经办', value: input.actorName },
      ...(input.summary ? [{ label: '归档说明', value: input.summary.slice(0, 180) }] : []),
    ],
    actions: [
      {
        id: 'open-closeout',
        label: '查看交付台账',
        kind: 'open_app',
        appId: 'production.management',
        route,
        primary: true,
      },
      {
        id: 'open-files',
        label: '打开归档目录',
        kind: 'open_app',
        appId: 'files.workspace',
        route: `/location/space.project`,
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}
