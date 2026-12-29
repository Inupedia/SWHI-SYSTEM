import { EnterpriseSessionGate } from '@/adapters/EnterpriseSessionGate'
import { usePmDataMode } from '@/adapters/data-mode'
import { DomainGate } from '@/app/DataGate'
import type { DomainStoreKey } from '@/app/domain-stores'
import { EnterpriseProgressWorkspace } from './progress/EnterpriseProgressWorkspace'
import { PreviewProgressWorkspace } from './progress/PreviewProgressWorkspace'

const PLANNING_AND_PROGRESS: readonly DomainStoreKey[] = ['planning', 'progress']

export function Progress() {
  const { isEnterpriseHost } = usePmDataMode()
  if (isEnterpriseHost) {
    return (
      <EnterpriseSessionGate>
        <EnterpriseProgressWorkspace />
      </EnterpriseSessionGate>
    )
  }
  return (
    <DomainGate domains={PLANNING_AND_PROGRESS}>
      <PreviewProgressWorkspace />
    </DomainGate>
  )
}
