type Loader = () => Promise<unknown>

const previewFeatureLoaders: Record<string, Loader> = import.meta.env.DEV
  ? {
      hours: () => import('../features/Hours'),
      'hours-review': () => import('../features/Hours'),
      resources: () => import('../features/Workload'),
      settings: () => import('../features/Administration'),
    }
  : {}

const featureLoaders: Record<string, Loader> = {
  projects: () => import('../features/Projects'),
  collab: () => import('../features/HostedCollabProjectsIndex'),
  applications: () => import('../features/Applications'),
  map: () => import('../features/Spatial'),
  ...previewFeatureLoaders,
}

const previewStageLoaders: Record<string, Loader> = import.meta.env.DEV
  ? {
      materials: () => import('../features/Materials'),
      progress: () => import('../features/Progress'),
      tasks: () => import('../features/TaskDispatch'),
      'field-service': () => import('../features/FieldService'),
      commercial: () => import('../features/CommercialOutsourcing'),
      outsourcing: () => import('../features/CommercialOutsourcing'),
      closeout: () => import('../features/DeliveryCloseout'),
      forms: () => import('../features/StandardForms'),
    }
  : {}

const stageLoaders: Record<string, Loader> = {
  overview: () => import('../features/ProjectSpace'),
  planning: () => import('../features/Planning'),
  team: () => import('../features/Team'),
  execution: () => import('../features/HostedCollabWorkflow'),
  collaboration: () => import('../features/HostedCollabWorkflow'),
  map: () => import('../features/Spatial'),
  ...previewStageLoaders,
}

function warm(loader?: Loader) {
  void loader?.().catch(() => {
    // A failed warm-up must never interrupt navigation; the route will retry.
  })
}

export function preloadRoute(path: string) {
  const pathname = path.split('?')[0].split('#')[0]
  if (!pathname.startsWith('/')) return
  const [first] = pathname.slice(1).split('/')
  if (first === 'projects') {
    const parts = pathname.split('/').filter(Boolean)
    if (parts[2] === 'stages') {
      const stageModule = parts[4] ?? 'overview'
      warm(stageLoaders[stageModule])
      if (stageModule === 'tasks' && parts.length > 5) warm(stageLoaders.execution)
      return
    }
    warm(featureLoaders.projects)
    return
  }
  if (first === 'applications') {
    warm(featureLoaders.applications)
    return
  }
  warm(featureLoaders[first])
}
