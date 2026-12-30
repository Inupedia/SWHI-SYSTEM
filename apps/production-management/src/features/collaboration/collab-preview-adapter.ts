import type {
  CollabTaskReview,
  CollabWorkflowAttachment,
  CollabWorkflowDelivery,
  CollabWorkflowHandoff,
  CollabWorkflowTask,
  StageWorkflowSnapshot,
} from '@/integration/collab-workflow-api'
import type { CloseoutAdminData } from '@/stores/closeout-admin'
import type { WorkflowData } from '@/stores/workflow'
import type { Database } from '@/types/domain'

export interface PreviewCollabOverlay {
  addedTasks: CollabWorkflowTask[]
  taskPatches: Record<
    string,
    {
      state?: string
      attachments?: CollabWorkflowAttachment[]
      reviews?: CollabTaskReview[]
    }
  >
  addedHandoffs: CollabWorkflowHandoff[]
  handoffDecisions: Record<
    string,
    {
      status: 'accepted' | 'rejected'
      decisionNote: string
      decidedByName: string
      decidedAt: string
    }
  >
  addedDeliveries: CollabWorkflowDelivery[]
}

export const EMPTY_PREVIEW_OVERLAY: PreviewCollabOverlay = {
  addedTasks: [],
  taskPatches: {},
  addedHandoffs: [],
  handoffDecisions: {},
  addedDeliveries: [],
}

function makePreviewAttachment(id: string, filename: string): CollabWorkflowAttachment {
  return {
    name: filename,
    ref: {
      v: 1,
      resourceId: id,
    },
  }
}

function normalizeCollabState(rawState: string): string {
  if (rawState === '已完成') return '已完成'
  if (rawState === '校核中') return '校核中'
  if (rawState === '审查中') return '审查中'
  if (rawState.includes('修改') || rawState === '整改中') return '整改中'
  return '设计中'
}

export function buildPreviewCollabSnapshot(
  projectId: string,
  stageId: string,
  production: Database | null,
  workflow: WorkflowData | null,
  closeout: CloseoutAdminData | null,
  overlay: PreviewCollabOverlay,
): StageWorkflowSnapshot | null {
  if (!production) return null
  const project = production.projects.find((p) => p.id === projectId && p.accessible)
  const stage = production.stages.find((s) => s.id === stageId && s.projectId === projectId)
  if (!project || !stage) return null

  const peopleById = new Map(production.people.map((p) => [p.id, p.name]))
  const discById = new Map(production.disciplines.map((d) => [d.id, d.name]))
  const sourceTasks = (workflow?.tasks ?? production.tasks).filter(
    (t) => t.projectId === projectId && t.stageId === stageId,
  )
  const assignments = workflow?.assignments ?? production.assignments
  const submissions = workflow?.submissions ?? production.taskSubmissions
  const opinions = workflow?.opinions ?? production.taskReviewOpinions

  const baseTasks: CollabWorkflowTask[] = sourceTasks.map((t) => {
    const taskAssigns = assignments.filter((a) => a.taskId === t.id)
    const designer = taskAssigns.find((a) => a.role === '设计主办' && a.isPrimary)
    const checker = taskAssigns.find((a) => a.role === '校核主办' && a.isPrimary)
    const reviewer = taskAssigns.find((a) => a.role === '审查主办' && a.isPrimary)
    const taskSubs = submissions.filter((s) => s.taskId === t.id)
    const taskOps = opinions.filter((o) => o.taskId === t.id)

    const baseAttachments: CollabWorkflowAttachment[] = taskSubs.flatMap((s) =>
      s.files.map((f) => makePreviewAttachment(f.id, `${f.filename} (${s.versionNo})`)),
    )

    const subReviews: CollabTaskReview[] = taskSubs.map((s) => ({
      id: s.id,
      task_id: t.id,
      round: s.revisionNo,
      action: 'submit',
      actor_user_id: s.submitterId,
      actor_name: peopleById.get(s.submitterId) ?? '设计主办',
      comment: s.summary,
      attachments: s.files.map((f) => makePreviewAttachment(f.id, f.filename)),
      batch_id: s.id,
      created_at: s.submittedAt,
    }))
    const opReviews: CollabTaskReview[] = taskOps.map((o) => ({
      id: o.id,
      task_id: t.id,
      round: o.round,
      action:
        o.status === '待整改'
          ? o.reviewerRole === '校核主办'
            ? 'check_reject'
            : 'review_reject'
          : o.reviewerRole === '校核主办'
            ? 'check_pass'
            : 'review_pass',
      actor_user_id: o.reviewerId,
      actor_name: peopleById.get(o.reviewerId) ?? o.reviewerRole,
      comment: o.content,
      attachments: [],
      batch_id: null,
      created_at: o.createdAt,
    }))

    const patch = overlay.taskPatches[t.id]
    const mergedReviews = [...(patch?.reviews ?? []), ...opReviews, ...subReviews].sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    )

    return {
      id: t.id,
      projectId,
      stageId,
      title: t.title,
      discipline: discById.get(t.disciplineId) ?? '水工',
      state: patch?.state ?? normalizeCollabState(t.state),
      roleLabel: '设计主办',
      assigneeName: (designer && peopleById.get(designer.personId)) ?? '设计主办',
      assigneeLogin: null,
      description: t.description ?? t.deliverable ?? '',
      checkerName: (checker && peopleById.get(checker.personId)) ?? null,
      reviewerName: (reviewer && peopleById.get(reviewer.personId)) ?? null,
      attachments: patch?.attachments ?? baseAttachments,
      currentSubmissionBatchId: taskSubs.at(-1)?.id ?? null,
      dueDate: t.plannedEnd ?? t.deadline?.slice(0, 10) ?? null,
      updatedAt: t.updatedAt,
      reviews: mergedReviews,
    }
  })

  const tasks = [
    ...overlay.addedTasks.filter((t) => t.projectId === projectId && t.stageId === stageId),
    ...baseTasks,
  ].map((item) => {
    const patch = overlay.taskPatches[item.id]
    if (!patch) return item
    return {
      ...item,
      state: patch.state ?? item.state,
      attachments: patch.attachments ?? item.attachments,
      reviews: patch.reviews ? [...patch.reviews, ...item.reviews] : item.reviews,
    }
  })

  const baseHandoffs: CollabWorkflowHandoff[] = (workflow?.handoffBatches ?? [])
    .filter((b) => b.projectId === projectId && b.stageId === stageId)
    .map((b) => {
      const firstReceipt = b.receipts[0]
      const allAccepted = b.receipts.length > 0 && b.receipts.every((r) => r.status === '已接收')
      const anyReturned = b.receipts.some((r) => r.status === '已退回')
      const baseStatus: CollabWorkflowHandoff['status'] = allAccepted
        ? 'accepted'
        : anyReturned
          ? 'rejected'
          : 'sent'
      const override = overlay.handoffDecisions[b.id]
      return {
        id: b.id,
        projectId,
        stageId,
        title: b.title,
        fromDiscipline: discById.get(b.providerDisciplineId) ?? b.providerDisciplineId,
        toDiscipline: firstReceipt
          ? (discById.get(firstReceipt.recipientDisciplineId) ?? firstReceipt.recipientDisciplineId)
          : '相关专业',
        senderName: peopleById.get(b.providerId) ?? '提资负责人',
        receiverUserId: firstReceipt?.recipientId ?? null,
        receiverName: (firstReceipt && peopleById.get(firstReceipt.recipientId)) ?? '接收负责人',
        description: `${b.contentDepth}${b.effectiveObject ? ` · 适用范围：${b.effectiveObject}` : ''}`,
        status: override?.status ?? baseStatus,
        attachments: [makePreviewAttachment(b.file.id, `${b.file.filename} (${b.versionNo})`)],
        batchId: b.id,
        decisionNote: override?.decisionNote ?? firstReceipt?.note ?? '',
        decidedByName:
          override?.decidedByName ??
          (firstReceipt?.processedAt ? (peopleById.get(firstReceipt.recipientId) ?? null) : null),
        decidedAt: override?.decidedAt ?? firstReceipt?.processedAt ?? null,
        conversationId: null,
        messageId: null,
        createdAt: b.sentAt ?? b.createdAt,
      }
    })

  const handoffs = [
    ...overlay.addedHandoffs
      .filter((h) => h.projectId === projectId && h.stageId === stageId)
      .map((h) => (overlay.handoffDecisions[h.id] ? { ...h, ...overlay.handoffDecisions[h.id] } : h)),
    ...baseHandoffs,
  ]

  const archiveSet = new Set(
    (closeout?.archives ?? [])
      .filter((a) => a.projectId === projectId && a.stageId === stageId)
      .map((a) => a.deliveryBatchId),
  )
  const baseDeliveries: CollabWorkflowDelivery[] = (closeout?.batches ?? [])
    .filter((d) => d.projectId === projectId && d.stageId === stageId)
    .map((d) => ({
      id: d.id,
      projectId,
      stageId,
      title: `第 ${d.batchNo} 批正式成果交付${d.recipientUnit ? ` · ${d.recipientUnit}` : ''}`,
      summary: d.items.map((i) => `${i.productName}（${i.productLevel}级）`).join('、'),
      status: d.status === '已交付' || archiveSet.has(d.id) ? 'archived' : 'draft',
      taskIds: d.items.map((i) => i.taskId),
      attachments: d.items.map((i) => makePreviewAttachment(i.id, i.productName)),
      createdByName: peopleById.get(d.createdBy) ?? '项目设总',
      archivedAt: d.receiptDate ?? d.updatedAt,
      conversationId: null,
      messageId: null,
      createdAt: d.createdAt,
    }))

  return {
    project: {
      id: project.id,
      code: project.code,
      name: project.name,
      type: project.type,
      status: project.status,
      leadName: peopleById.get(project.leadId) ?? '项目设总',
      currentStageId: project.currentStageId,
      conversationId: 'preview-conv',
      fileSpaceRootId: 'preview-space',
    },
    stage: {
      id: stage.id,
      name: stage.name,
      status: stage.status,
      startDate: stage.start,
      endDate: stage.end,
    },
    tasks,
    handoffs,
    deliveries: [
      ...overlay.addedDeliveries.filter((d) => d.projectId === projectId && d.stageId === stageId),
      ...baseDeliveries,
    ],
  }
}

export function applyPreviewCreateTask(
  prev: PreviewCollabOverlay,
  params: {
    id: string
    projectId: string
    stageId: string
    dueDate: string
    actorName: string
    input: {
      title: string
      discipline: string
      assigneeName?: string
      checkerName?: string
      reviewerName?: string
      description?: string
    }
  },
): PreviewCollabOverlay {
  return {
    ...prev,
    addedTasks: [
      {
        id: params.id,
        projectId: params.projectId,
        stageId: params.stageId,
        title: params.input.title,
        discipline: params.input.discipline,
        state: '设计中',
        roleLabel: '设计主办',
        assigneeName: params.input.assigneeName ?? params.actorName,
        assigneeLogin: null,
        description: params.input.description ?? '',
        checkerName: params.input.checkerName ?? null,
        reviewerName: params.input.reviewerName ?? null,
        attachments: [],
        currentSubmissionBatchId: null,
        dueDate: params.dueDate,
        updatedAt: new Date().toISOString(),
        reviews: [],
      },
      ...prev.addedTasks,
    ],
  }
}

export function applyPreviewSubmitReview(
  prev: PreviewCollabOverlay,
  params: {
    taskId: string
    target?: CollabWorkflowTask
    actorId: string
    actorName: string
    comment: string
    files: CollabWorkflowAttachment[]
  },
): PreviewCollabOverlay {
  const currentPatch = prev.taskPatches[params.taskId]
  return {
    ...prev,
    taskPatches: {
      ...prev.taskPatches,
      [params.taskId]: {
        state: '校核中',
        attachments: [...params.files, ...(params.target?.attachments ?? [])],
        reviews: [
          {
            id: `rev-${Date.now()}`,
            task_id: params.taskId,
            round: (params.target?.reviews.length ?? 0) + 1,
            action: 'submit',
            actor_user_id: params.actorId,
            actor_name: params.actorName,
            comment: params.comment,
            attachments: params.files,
            batch_id: null,
            created_at: new Date().toISOString(),
          },
          ...(currentPatch?.reviews ?? []),
        ],
      },
    },
  }
}

export function applyPreviewReviewDecision(
  prev: PreviewCollabOverlay,
  params: {
    taskId: string
    target?: CollabWorkflowTask
    stage: 'check' | 'review'
    decision: 'pass' | 'reject'
    actorId: string
    actorName: string
    comment: string
  },
): { next: PreviewCollabOverlay; nextState: string } {
  const nextState =
    params.decision === 'reject' ? '整改中' : params.stage === 'check' ? '审查中' : '已完成'
  const action: CollabTaskReview['action'] =
    params.stage === 'check'
      ? params.decision === 'pass'
        ? 'check_pass'
        : 'check_reject'
      : params.decision === 'pass'
        ? 'review_pass'
        : 'review_reject'
  const currentPatch = prev.taskPatches[params.taskId]
  return {
    nextState,
    next: {
      ...prev,
      taskPatches: {
        ...prev.taskPatches,
        [params.taskId]: {
          ...currentPatch,
          state: nextState,
          reviews: [
            {
              id: `rev-${Date.now()}`,
              task_id: params.taskId,
              round: Math.max(1, params.target?.reviews.length ?? 1),
              action,
              actor_user_id: params.actorId,
              actor_name: params.actorName,
              comment: params.comment,
              attachments: [],
              batch_id: null,
              created_at: new Date().toISOString(),
            },
            ...(currentPatch?.reviews ?? []),
          ],
        },
      },
    },
  }
}

export function applyPreviewCreateHandoff(
  prev: PreviewCollabOverlay,
  params: {
    projectId: string
    stageId: string
    senderName: string
    attachments: CollabWorkflowAttachment[]
    input: {
      title: string
      fromDiscipline: string
      toDiscipline: string
      receiverName: string
      description: string
    }
  },
): PreviewCollabOverlay {
  return {
    ...prev,
    addedHandoffs: [
      {
        id: `preview-handoff-${Date.now()}`,
        projectId: params.projectId,
        stageId: params.stageId,
        ...params.input,
        senderName: params.senderName,
        receiverUserId: null,
        status: 'sent',
        attachments: params.attachments,
        batchId: null,
        decisionNote: '',
        decidedByName: null,
        decidedAt: null,
        conversationId: null,
        messageId: null,
        createdAt: new Date().toISOString(),
      },
      ...prev.addedHandoffs,
    ],
  }
}

export function applyPreviewDecideHandoff(
  prev: PreviewCollabOverlay,
  params: {
    handoffId: string
    decision: 'accepted' | 'rejected'
    note: string
    actorName: string
  },
): PreviewCollabOverlay {
  return {
    ...prev,
    handoffDecisions: {
      ...prev.handoffDecisions,
      [params.handoffId]: {
        status: params.decision,
        decisionNote: params.note,
        decidedByName: params.actorName,
        decidedAt: new Date().toISOString(),
      },
    },
  }
}

export function applyPreviewCreateDelivery(
  prev: PreviewCollabOverlay,
  params: {
    projectId: string
    stageId: string
    actorName: string
    completedTasks: CollabWorkflowTask[]
    input: { title: string; summary: string }
  },
): PreviewCollabOverlay {
  return {
    ...prev,
    addedDeliveries: [
      {
        id: `preview-delivery-${Date.now()}`,
        projectId: params.projectId,
        stageId: params.stageId,
        title: params.input.title,
        summary: params.input.summary,
        status: 'archived',
        taskIds: params.completedTasks.map((t) => t.id),
        attachments: params.completedTasks.flatMap((t) => t.attachments),
        createdByName: params.actorName,
        archivedAt: new Date().toISOString().slice(0, 10),
        conversationId: null,
        messageId: null,
        createdAt: new Date().toISOString(),
      },
      ...prev.addedDeliveries,
    ],
  }
}
