import { EnterpriseSessionGate } from '@/adapters/EnterpriseSessionGate'
import { usePmDataMode } from '@/adapters/data-mode'
import { EnterprisePlanningWorkspace } from './planning/EnterprisePlanningWorkspace'
import { ProjectPlanningWorkspace } from './planning/ProjectPlanningWorkspace'

export function ProjectPlanning() {
  const { isEnterpriseHost } = usePmDataMode()
  if (isEnterpriseHost) {
    return (
      <EnterpriseSessionGate>
        <EnterprisePlanningWorkspace />
      </EnterpriseSessionGate>
    )
  }
  return <ProjectPlanningWorkspace />
}
