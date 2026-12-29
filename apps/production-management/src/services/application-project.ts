import type { PmProjectVo } from '@swhi/api-client/legacy/enterprise-pm'
import type { ApplicationDraftInput } from './applications'
import { mapProjectVoToRecord, toIdString } from './enterprise-archiving'

export interface ApplicationProjectChoice {
  id: string
  name: string
}

/** Read-only facts from the selected project. Empty strings mean the project has no such value. */
export interface ApplicationProjectFacts {
  engineeringName: string
  projectCode: string
  contractNo: string
  contractAmount: string
  ownerName: string
  location: string
}

function dateOnly(value: string) {
  const normalized = value.trim().replaceAll('/', '-')
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(normalized)
  return match?.[1] ?? ''
}

function resolveLead(
  chiefUserId: string,
  chiefUserName: string,
  people: readonly { id: string; name: string }[],
) {
  if (chiefUserId && people.some((person) => person.id === chiefUserId)) return chiefUserId
  if (chiefUserName) {
    const matched = people.find((person) => person.name === chiefUserName)
    if (matched) return matched.id
  }
  return chiefUserId
}

export function projectCatalogChoices(projects: readonly PmProjectVo[]): ApplicationProjectChoice[] {
  return projects
    .flatMap((project) => {
      const id = toIdString(project.id)
      const name = project.projectName?.trim() ?? ''
      if (!id || !name) return []
      return [{ id, name }]
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN') || left.id.localeCompare(right.id))
}

export function applicationProjectFacts(project: PmProjectVo): ApplicationProjectFacts {
  const record = mapProjectVoToRecord(project)
  return {
    engineeringName: record.engineeringName.trim(),
    projectCode: record.projectCode.trim(),
    contractNo: record.contractNo.trim(),
    contractAmount: record.contractAmount.trim(),
    ownerName: record.ownerName.trim(),
    location: record.location.trim(),
  }
}

/**
 * Copies project archive fields onto a new application.
 * Missing values stay blank. Contract reference and application-only narrative are kept.
 */
export function fillApplicationDraft(
  draft: ApplicationDraftInput,
  project: PmProjectVo,
  people: readonly { id: string; name: string }[] = [],
): ApplicationDraftInput {
  const record = mapProjectVoToRecord(project)
  const projectType = record.engineeringTypeName.trim()
  return {
    ...draft,
    projectName: record.projectName.trim(),
    projectType,
    projectSubTypes: projectType === '多类型组合' ? record.engineeringSubTypes : [],
    engineeringGrade: record.engineeringGrade.trim(),
    engineeringScale: record.engineeringScale.trim(),
    constructionNature: record.constructionNature.trim(),
    stageName: record.constructionStage.trim(),
    leadId: resolveLead(record.chiefUserId, record.chiefUserName.trim(), people),
    planStart: dateOnly(record.plannedStartDate),
    planEnd: dateOnly(record.plannedEndDate),
    designStages: [...(project.designStages ?? [])],
    customApproverUserId: toIdString(project.customApproverUserId),
  }
}

export function clearApplicationProjectFields(draft: ApplicationDraftInput): ApplicationDraftInput {
  return {
    ...draft,
    projectName: '',
    projectType: '',
    projectSubTypes: [],
    engineeringGrade: '',
    engineeringScale: '',
    constructionNature: '',
    stageName: '',
    leadId: '',
    planStart: '',
    planEnd: '',
    designStages: [],
    customApproverUserId: '',
  }
}
