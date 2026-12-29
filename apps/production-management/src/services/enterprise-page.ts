import { createRuoYiCondition } from '@swhi/api-client/legacy'
import { requiredId } from './enterprise-project-operations'

export function projectPageQuery(pmProjectId: string, pageNum = 1, field = 'pmProjectId') {
  return {
    pageNum,
    pageSize: 50,
    conditions: [createRuoYiCondition(field, 'eq', requiredId(pmProjectId))],
  }
}

export function idQuery(id: string) {
  return { conditions: [createRuoYiCondition('id', 'eq', requiredId(id))] }
}

export function asList<T>(value: readonly T[] | null | undefined): T[] {
  return Array.isArray(value) ? [...value] : []
}
