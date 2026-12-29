import { useEffect, useState } from 'react'
import type { StandardFormDefinition } from '@swhi/production-domain/standard-forms'

export const preferredForms = new Set(['020', '022', '023', '025'])

export function useStandardFormDefinitions() {
  const [definitions, setDefinitions] = useState<StandardFormDefinition[]>([])
  useEffect(() => {
    let current = true
    void import('@swhi/production-domain/standard-forms').then(({ standardFormDefinitions }) => {
      if (current) setDefinitions(standardFormDefinitions)
    })
    return () => {
      current = false
    }
  }, [])
  return definitions
}

export function formPath(
  projectId: string,
  stageId: string,
  code?: string,
  source?: string,
  query?: string,
) {
  const path = `/projects/${projectId}/stages/${stageId}/forms${code ? `/${code}` : ''}`
  const search = new URLSearchParams()
  if (source) search.set('source', source)
  if (query) search.set('q', query)
  const suffix = search.toString()
  return suffix ? `${path}?${suffix}` : path
}
