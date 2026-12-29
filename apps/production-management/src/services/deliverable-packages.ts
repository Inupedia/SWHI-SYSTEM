import { mockDatabase, ServiceError } from '@/services/production'
import type { DeliverableWorkPackageItem, WorkflowFile } from '@/types/domain'

let delivPkgSeq = 0
function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${(++delivPkgSeq).toString(36)}`
}

function nowIso() {
  return new Date().toISOString()
}

export function listDeliverableWorkPackages(
  projectId: string,
  stageId: string,
): DeliverableWorkPackageItem[] {
  return structuredClone(
    mockDatabase.deliverableWorkPackages.filter(
      (item) => item.projectId === projectId && item.stageId === stageId,
    ),
  )
}

export function submitDeliverableWorkPackage(
  projectId: string,
  stageId: string,
  input: {
    itemId?: string
    disciplineId: string
    title: string
    sourceWorkPackageId?: string
    files: Array<{ filename: string; size: number; changeNote?: string }>
  },
  actorId: string,
): DeliverableWorkPackageItem {
  if (!input.files.length) {
    throw new ServiceError('VALIDATION', '提交成果前请至少选择一个成果文件或样例文件。')
  }
  const timestamp = nowIso()
  let item = input.itemId
    ? mockDatabase.deliverableWorkPackages.find((entry) => entry.id === input.itemId)
    : undefined

  if (item) {
    const nextNum = Number(item.versionNo.replace(/^V/i, '')) + 1 || 2
    const nextVersion = `V${nextNum}`
    const newFiles: WorkflowFile[] = input.files.map((f) => ({
      id: makeId('deliv-file'),
      filename: f.filename,
      versionNo: nextVersion,
      size: f.size,
      uploadedBy: actorId,
      uploadedAt: timestamp,
      changeNote: f.changeNote || '修订提交',
    }))
    item.versionNo = nextVersion
    item.files = [...newFiles, ...item.files]
    item.status = '已提交待交付'
    item.submittedBy = actorId
    item.submittedAt = timestamp
    item.updatedAt = timestamp
  } else {
    const newFiles: WorkflowFile[] = input.files.map((f) => ({
      id: makeId('deliv-file'),
      filename: f.filename,
      versionNo: 'V1',
      size: f.size,
      uploadedBy: actorId,
      uploadedAt: timestamp,
      changeNote: f.changeNote || '首次提交成果工作包',
    }))
    item = {
      id: makeId('deliverable-wp'),
      projectId,
      stageId,
      sourceWorkPackageId: input.sourceWorkPackageId || `wp-manual-${Date.now().toString(36)}`,
      disciplineId: input.disciplineId,
      title: input.title.trim() || '专业成果工作包',
      leadId: actorId,
      versionNo: 'V1',
      files: newFiles,
      status: '已提交待交付',
      submittedBy: actorId,
      submittedAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    mockDatabase.deliverableWorkPackages.unshift(item)
  }
  return structuredClone(item)
}

export function operateDeliverableWorkPackage(
  itemId: string,
  operation: '交付' | '归档',
  actorId: string,
): DeliverableWorkPackageItem {
  const item = mockDatabase.deliverableWorkPackages.find((entry) => entry.id === itemId)
  if (!item) throw new ServiceError('NOT_FOUND', '未找到该成果工作包记录。')
  if (item.status === '待提交') {
    throw new ServiceError('CONFLICT', '成果尚未提交，不能直接办理交付或归档。')
  }
  const timestamp = nowIso()
  if (operation === '交付') {
    const batchNo =
      Math.max(
        0,
        ...mockDatabase.deliveryBatches
          .filter((b) => b.projectId === item.projectId && b.stageId === item.stageId)
          .map((b) => b.batchNo),
      ) + 1
    const batchId = makeId('deliv-batch-wp')
    mockDatabase.deliveryBatches.unshift({
      id: batchId,
      projectId: item.projectId,
      stageId: item.stageId,
      batchNo,
      items: [
        {
          id: makeId('deliv-item'),
          taskId: item.sourceWorkPackageId,
          submissionId: `${item.id}@${item.versionNo}`,
          productName: `${item.title}（${item.versionNo}）`,
          productLevel: 'B',
          productCode: `DEL-${item.versionNo}`,
          qualityResult: '质量通过',
          signatureRequirements: ['专业负责人'],
          signatureEvidence: [],
        },
      ],
      recipientUnit: '业主建设管理单位',
      recipientPerson: '建设单位代表',
      method: '电子',
      status: '已交付',
      returnNote: '',
      events: [
        {
          id: makeId('deliv-evt'),
          actorId,
          action: '成果工作包办理交付',
          detail: `引用不可变成果版本 ${item.versionNo} 完成交付登记。`,
          createdAt: timestamp,
        },
      ],
      createdBy: actorId,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    item.linkedDeliveryBatchId = batchId
    item.status = '已交付'
  } else {
    item.linkedArchiveId = `ARC-${item.versionNo}-${Date.now().toString(36).toUpperCase()}`
    item.status = '已归档'
  }
  item.updatedAt = timestamp
  return structuredClone(item)
}
