import { useParams } from 'react-router-dom'
import { EnterpriseSessionGate } from '@/adapters/EnterpriseSessionGate'
import { usePmDataMode } from '@/adapters/data-mode'
import { EnterpriseMaterialsWorkspace } from './materials/EnterpriseMaterialsWorkspace'
import { PreviewMaterialsWorkspace } from './materials/MaterialsDirectoryWorkspace'

export function Materials() {
  const { isEnterpriseHost } = usePmDataMode()
  const { projectId = '', stageId = '' } = useParams()

  if (isEnterpriseHost) {
    return (
      <EnterpriseSessionGate>
        <EnterpriseMaterialsWorkspace />
      </EnterpriseSessionGate>
    )
  }

  return (
    <PreviewMaterialsWorkspace
      key={`${projectId}:${stageId}`}
      projectId={projectId}
      stageId={stageId}
    />
  )
}
