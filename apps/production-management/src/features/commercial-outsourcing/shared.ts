import type { OutsourcingDraftInput } from '@/services/outsourcing'
import { today } from '@/app/utils'

export const currentMonth = () => today().slice(0, 7)

export const money = (amount: number) =>
  `¥${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(amount)}`

export const personName = (people: Array<{ id: string; name: string }>, id: string) =>
  people.find((item) => item.id === id)?.name ?? '未知人员'

export const controlClass = 'h-10 text-control'
export const formGridClass = 'grid gap-3 sm:grid-cols-2'

export type CommercialWorkspace = 'basis' | 'allocation' | 'cost' | 'improvement' | 'portfolio'

export const commercialWorkspaceLabels: Record<CommercialWorkspace, string> = {
  basis: '生产依据',
  allocation: '产值分配',
  cost: '成本归属',
  improvement: '偏差改进',
  portfolio: '授权项目汇总',
}

export function scrollToWorkspaceForm(selector: string) {
  document.querySelector(selector)?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  })
}

export const initialOutsourcingDraft = (
  projectId: string,
  stageId: string,
  disciplineId: string,
  acceptanceOwnerId: string,
): OutsourcingDraftInput => ({
  projectId,
  stageId,
  disciplineId,
  qualityTaskId: undefined,
  acceptanceOwnerId,
  name: '',
  scope: '',
  reason: '',
  budgetYuan: 0,
  contact: '',
  method: '询价',
  customerConsent: '不适用',
  customerConsentEvidence: '',
  dueDate: '',
})
