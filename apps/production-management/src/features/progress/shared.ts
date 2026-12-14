import type { PlanChangeInput, PlanChangeItemInput, ProgressInput } from '@/services/progress'
import type { PlanChange, PlanNode } from '@/types/domain'

export type ProgressTabKey = 'feedback' | 'correction' | 'change' | 'history'

export const emptyProgress: ProgressInput = {
  reportedProgress: 0,
  progressEvidence: '',
  actualStart: '',
  actualEnd: '',
  forecastStart: '',
  forecastEnd: '',
}

export const defaultOpinion = '已核对专业成果、实际进展及预计完成日期。'

export const planChangeStatuses = ['变更核对中', '变更待审批', '变更退回', '批准待发布', '已发布'] as const

export const progressTones = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5'] as const

export function latestByTime<T extends { reportedAt: string }>(records: T[]) {
  return [...records].sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0]
}

export function disciplineName(id: string | null, disciplines: { id: string; name: string }[]) {
  return disciplines.find((item) => item.id === id)?.name ?? '阶段'
}

export function initials(name: string | undefined) {
  return name?.slice(0, 1) ?? '—'
}

export function inputFromNode(node: PlanNode): PlanChangeItemInput {
  return {
    nodeId: node.id,
    proposedStartDate: node.startDate,
    proposedEndDate: node.endDate,
    proposedHandoffDate: node.handoffDate,
    proposedOutputRequirement: node.outputRequirement,
    impactScope: '',
    deliverableImpact: '',
  }
}

export function loadChangeDraft(change: PlanChange): PlanChangeInput {
  return { reason: change.reason, items: change.items.map((item) => ({ ...item })) }
}

export function progressWidth(value: number | undefined) {
  return Math.max(0, Math.min(100, value ?? 0))
}
