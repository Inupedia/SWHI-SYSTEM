type Loader = () => Promise<unknown>

const featureLoaders: Record<string, Loader> = {
  projects: () => import('../features/Projects'),
  applications: () => import('../features/Applications'),
  hours: () => import('../features/Hours'),
  'hours-review': () => import('../features/Hours'),
  resources: () => import('../features/Workload'),
  map: () => import('../features/Spatial'),
  settings: () => import('../features/Administration'),
}

const stageLoaders: Record<string, Loader> = {
  overview: () => import('../features/ProjectSpace'),
  planning: () => import('../features/Planning'),
  materials: () => import('../features/Materials'),
  team: () => import('../features/Team'),
  progress: () => import('../features/Progress'),
  tasks: () => import('../features/TaskDispatch'),
  execution: () => import('../features/TaskExecution'),
  collaboration: () => import('../features/Collaboration'),
  'field-service': () => import('../features/FieldService'),
  commercial: () => import('../features/CommercialOutsourcing'),
  outsourcing: () => import('../features/CommercialOutsourcing'),
  closeout: () => import('../features/DeliveryCloseout'),
  forms: () => import('../features/StandardForms'),
  map: () => import('../features/Spatial'),
}

function warm(loader?: Loader) {
  void loader?.().catch(() => {
    // A failed warm-up must never interrupt navigation; the route will retry.
  })
}

/**
 * Warm the lazy route chunk from a hover or keyboard focus so the click can
 * update the workspace and its navigation state without waiting on the network.
 */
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
