import { useSystemHostStatus } from '@/integration/host-status'
import { HostedPlanning } from './planning/HostedPlanning'
import { ProjectPlanning as DemoProjectPlanning } from './planning/ProjectPlanningView'

export function ProjectPlanning() {
  const hostedReady = useSystemHostStatus((state) => state.hosted && state.businessAuth === 'authenticated')
  if (hostedReady) return <HostedPlanning />
  return <DemoProjectPlanning />
}
