import { useEffect, useState } from 'react'
import { createRuoYiCondition } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi, classifyEnterpriseApiError } from '@/integration/enterprise-api'
import { mapEnterpriseProjectToDomainView } from '@/services/enterprise-archiving'

type View = ReturnType<typeof mapEnterpriseProjectToDomainView>
export type EnterpriseScope = { key: string; view?: View; error?: string }

export function useEnterpriseScope(enabled: boolean, projectId?: string, stageId?: string, userId?: string) {
  const key = enabled && projectId && stageId ? JSON.stringify([userId, projectId, stageId]) : ''
  const [scope, setScope] = useState<EnterpriseScope>()
  useEffect(() => {
    let active = true
    setScope(undefined)
    if (!key || !projectId) return
    if (stageId !== projectId + '-stage-current') {
      setScope({ key, error: '无法识别该企业项目阶段，请从项目列表重新进入。' })
      return
    }
    enterpriseApi.pm.project
      .details({ conditions: [createRuoYiCondition('id', 'eq', projectId)] })
      .then((vo) => {
        if (!active) return
        const view = vo && mapEnterpriseProjectToDomainView(vo)
        if (!view || view.project.id !== projectId || view.stage.id !== stageId) {
          setScope({ key, error: '企业项目不存在或与所选项目不一致。' })
          return
        }
        setScope({ key, view })
      })
      .catch((error) => {
        if (active) setScope({ key, error: classifyEnterpriseApiError(error).message })
      })
    return () => {
      active = false
    }
  }, [key, projectId, stageId])
  return key && scope?.key === key ? scope : undefined
}
