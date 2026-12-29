import { Link } from 'react-router-dom'
import { Button } from '@swhi/system-ui'
import { stagePath } from '@/app/utils'
import { useProduction } from '@/stores/production'

export function ArchiveProjectEnterLink({
  projectId,
  projectName,
}: {
  projectId: string
  projectName: string
}) {
  const spaceProjects = useProduction((state) => state.data?.projects)
  const stageId =
    spaceProjects?.find((item) => item.id === projectId)?.currentStageId ??
    `${projectId}-stage-current`
  return (
    <Button asChild variant="ghost" size="sm">
      <Link to={stagePath(projectId, stageId)} aria-label={`进入项目 ${projectName}`}>
        进入
      </Link>
    </Button>
  )
}
