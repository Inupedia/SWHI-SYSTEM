import { lazy, useEffect, useRef } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom'
import { AppPage, Button, Failure, SystemUIProvider } from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { Shell, NotFound } from './app/Shell'
import { DomainGate } from './app/DataGate'
import type { DomainStoreKey } from './app/domain-stores'
import { useProduction } from './stores/production'
import { canAccessProjectStage } from './services/production'
import { FormValidationGuard } from './app/FormValidationGuard'
import { Workbench } from './features/Workbench'
import { useSystemHostStatus } from './integration/host-status'
import { SystemSdkBridge } from './integration/SystemSdkBridge'

const Projects = lazy(() => import('./features/Projects').then((module) => ({ default: module.Projects })))
const ProjectOverview = lazy(() => import('./features/ProjectSpace').then((module) => ({ default: module.ProjectOverview })))
const ApplicationDetail = lazy(() => import('./features/Applications').then((module) => ({ default: module.ApplicationDetail })))
const Applications = lazy(() => import('./features/Applications').then((module) => ({ default: module.Applications })))
const ProjectPlanning = lazy(() => import('./features/Planning').then((module) => ({ default: module.ProjectPlanning })))
const Materials = lazy(() => import('./features/Materials').then((module) => ({ default: module.Materials })))
const Team = lazy(() => import('./features/Team').then((module) => ({ default: module.Team })))
const Progress = lazy(() => import('./features/Progress').then((module) => ({ default: module.Progress })))
const TaskDispatch = lazy(() => import('./features/TaskDispatch').then((module) => ({ default: module.TaskDispatch })))
const Workload = lazy(() => import('./features/Workload').then((module) => ({ default: module.Workload })))
const TaskExecution = lazy(() => import('./features/TaskExecution').then((module) => ({ default: module.TaskExecution })))
const TaskWorkflowDetail = lazy(() => import('./features/TaskExecution').then((module) => ({ default: module.TaskWorkflowDetail })))
const Collaboration = lazy(() => import('./features/Collaboration').then((module) => ({ default: module.Collaboration })))
const FieldService = lazy(() => import('./features/FieldService').then((module) => ({ default: module.FieldService })))
const PersonalHours = lazy(() => import('./features/Hours').then((module) => ({ default: module.PersonalHours })))
const HoursReview = lazy(() => import('./features/Hours').then((module) => ({ default: module.HoursReview })))
const Commercial = lazy(() => import('./features/CommercialOutsourcing').then((module) => ({ default: module.Commercial })))
const Outsourcing = lazy(() => import('./features/CommercialOutsourcing').then((module) => ({ default: module.Outsourcing })))
const DeliveryCloseout = lazy(() => import('./features/DeliveryCloseout').then((module) => ({ default: module.DeliveryCloseout })))
const ProjectMapIndex = lazy(() => import('./features/Spatial').then((module) => ({ default: module.ProjectMapIndex })))
const ProjectMap = lazy(() => import('./features/Spatial').then((module) => ({ default: module.ProjectMap })))
const SystemAdministration = lazy(() => import('./features/Administration').then((module) => ({ default: module.SystemAdministration })))
const StandardForms = lazy(() => import('./features/StandardForms').then((module) => ({ default: module.StandardForms })))
const StandardFormDetail = lazy(() => import('./features/StandardForms').then((module) => ({ default: module.StandardFormDetail })))
const ComponentShowcase = import.meta.env.DEV
  ? lazy(() => import('./features/ComponentShowcase').then((module) => ({ default: module.ComponentShowcase })))
  : null
const HostedCollabProjectsIndex = lazy(() => import('./features/HostedCollabProjectsIndex').then((module) => ({ default: module.HostedCollabProjectsIndex })))
const HostedCollabWorkflow = lazy(() => import('./features/HostedCollabWorkflow').then((module) => ({ default: module.HostedCollabWorkflow })))

function ProjectScopeGate() {
  const { projectId, stageId } = useParams()
  const actorId = useProduction((state) => state.actorId)
  const hosted = useSystemHostStatus(s => s.hosted)
  const ready = useProduction(s => s.directoryReady)
  const error = useProduction(s => s.directoryError)
  const ensureDirectory = useProduction(s => s.ensureDirectory)
  const refreshDirectory = useProduction(s => s.refreshDirectory)
  const projectKnown = useProduction(s => Boolean(projectId && s.data?.projects.some((item) => item.id === projectId)))
  const refreshedMissingProject = useRef('')
  useEffect(() => {
    if (hosted) void ensureDirectory()
  }, [hosted, ensureDirectory])
  useEffect(() => {
    if (!hosted || !ready || !projectId || projectKnown || refreshedMissingProject.current === projectId) return
    refreshedMissingProject.current = projectId
    void refreshDirectory()
  }, [hosted, ready, projectId, projectKnown, refreshDirectory])
  if (hosted && !ready) {
    if (error) {
      return (
        <AppPage layout="viewport">
          <Empty
            fill
            variant={error.code === 'FORBIDDEN' ? 'locked' : 'empty'}
            title="无法读取项目目录"
            detail={error.message}
            action={<Button size="md" variant="outline" onClick={() => void ensureDirectory()}>重试</Button>}
          />
          <Failure testId="project-scope-error" error={error} retry={() => void ensureDirectory()} />
        </AppPage>
      )
    }
    return <p role="status" className="p-6 text-supporting text-muted-foreground">正在读取项目目录…</p>
  }
  if (!projectId || !stageId || !canAccessProjectStage(projectId, stageId, actorId)) {
    if (hosted && projectId && stageId) {
      return <HostedCollabWorkflow />
    }
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          variant="locked"
          title="没有该项目阶段的访问权限"
          detail="当前演示身份没有项目成员、任务任命或有效委派范围。"
          action={
            <Button asChild variant="outline">
              <Link to="/projects">返回授权项目</Link>
            </Button>
          }
        />
      </AppPage>
    )
  }
  return <Outlet />
}

const PLANNING_ONLY: readonly DomainStoreKey[] = ['planning']
const PLANNING_AND_PROGRESS: readonly DomainStoreKey[] = ['planning', 'progress']
const PLANNING_AND_DISPATCH: readonly DomainStoreKey[] = ['planning', 'dispatch']
const WORKFLOW_ONLY: readonly DomainStoreKey[] = ['workflow']
const OPERATIONS_ONLY: readonly DomainStoreKey[] = ['operations']
const S8_ONLY: readonly DomainStoreKey[] = ['s8']

function HostedSessionGate({ children }: { children: React.ReactNode }) {
  const status = useSystemHostStatus((s) => s.businessAuth)
  if (status === 'idle') return <p role="status" className="p-6 text-supporting text-muted-foreground">正在建立企业会话…</p>
  if (status !== 'authenticated') {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          variant="locked"
          title="企业业务会话不可用"
          detail="请重新打开生产管理或刷新当前窗口。"
          action={<Button size="md" variant="outline" onClick={() => window.location.reload()}>重新加载</Button>}
        />
        <Failure
          testId="hosted-session-error"
          error={{ code: 'FORBIDDEN', message: '企业业务会话不可用，请重新打开生产管理。' }}
          retry={() => window.location.reload()}
        />
      </AppPage>
    )
  }
  return children
}

function HostedSettingsUnavailable() {
  return (
    <AppPage layout="viewport">
      <Empty
        fill
        variant="locked"
        title="系统配置由平台统一管理"
        detail="宿主模式下不开放本地演示配置与演练页，请在桌面系统设置或企业管理后台进行配置与审计。"
        action={
          <Button asChild variant="outline">
            <Link to="/workbench">返回工作台</Link>
          </Button>
        }
      />
    </AppPage>
  )
}

function App() {
  const load = useProduction((s) => s.load)
  const hosted = useSystemHostStatus((s) => s.hosted)
  const user = useSystemHostStatus((s) => s.userSummary?.id)
  const auth = useSystemHostStatus((s) => s.businessAuth)
  useEffect(() => {
    void load()
  }, [load, hosted, user, auth])
  return (
    <SystemUIProvider>
      <BrowserRouter>
        <SystemSdkBridge />
        <Routes>
          <Route index element={<Navigate to="/workbench" replace />} />
          <Route element={<Shell />}>
            {import.meta.env.DEV && ComponentShowcase && <Route path="_design-system" element={<ComponentShowcase />} />}
            <Route path="workbench" element={<DomainGate domains={PLANNING_ONLY}><Workbench /></DomainGate>} />
            <Route path="hours" element={<DomainGate domains={OPERATIONS_ONLY}><PersonalHours /></DomainGate>} />
            <Route path="hours-review" element={<DomainGate domains={OPERATIONS_ONLY}><HoursReview /></DomainGate>} />
            <Route path="map" element={<DomainGate domains={S8_ONLY}><ProjectMapIndex /></DomainGate>} />
            <Route path="settings" element={hosted ? <HostedSessionGate><HostedSettingsUnavailable /></HostedSessionGate> : <DomainGate domains={S8_ONLY}><SystemAdministration /></DomainGate>} />
            <Route path="projects" element={<DomainGate domains={PLANNING_ONLY}><Projects /></DomainGate>} />
            <Route path="collab" element={hosted ? <HostedSessionGate><HostedCollabProjectsIndex /></HostedSessionGate> : <HostedCollabProjectsIndex />} />
            <Route path="collab/:projectId/:stageId" element={hosted ? <HostedSessionGate><HostedCollabWorkflow /></HostedSessionGate> : <HostedCollabWorkflow />} />
            <Route path="applications" element={<Applications />} />
            <Route path="applications/new" element={<ApplicationDetail />} />
            <Route path="applications/:applicationId" element={<ApplicationDetail />} />
            <Route path="resources" element={<DomainGate domains={PLANNING_AND_DISPATCH}><Workload /></DomainGate>} />
            <Route path="projects/:projectId/stages/:stageId" element={<ProjectScopeGate />}>
              <Route index element={<Navigate to="overview" replace />} />
              <Route path="tasks" element={<DomainGate domains={PLANNING_AND_DISPATCH}><TaskDispatch /></DomainGate>} />
              <Route path="execution" element={<DomainGate domains={WORKFLOW_ONLY}><TaskExecution /></DomainGate>} />
              <Route path="collaboration" element={<DomainGate domains={WORKFLOW_ONLY}><Collaboration /></DomainGate>} />
              <Route path="field-service" element={<DomainGate domains={WORKFLOW_ONLY}><FieldService /></DomainGate>} />
              <Route path="commercial" element={<DomainGate domains={OPERATIONS_ONLY}><Commercial /></DomainGate>} />
              <Route path="outsourcing" element={<DomainGate domains={OPERATIONS_ONLY}><Outsourcing /></DomainGate>} />
              <Route path="closeout" element={<DomainGate domains={S8_ONLY}><DeliveryCloseout /></DomainGate>} />
              <Route path="forms" element={<StandardForms />} />
              <Route path="forms/:formNo" element={<StandardFormDetail />} />
              <Route path="map" element={<DomainGate domains={S8_ONLY}><ProjectMap /></DomainGate>} />
              <Route path="planning" element={<DomainGate domains={PLANNING_ONLY}><ProjectPlanning /></DomainGate>} />
              <Route path="progress" element={<DomainGate domains={PLANNING_AND_PROGRESS}><Progress /></DomainGate>} />
              <Route path="materials" element={<Materials />} />
              <Route path="team" element={<Team />} />
              <Route path="overview" element={<DomainGate domains={PLANNING_AND_PROGRESS}><ProjectOverview /></DomainGate>} />
              <Route path="tasks/:taskId" element={<DomainGate domains={WORKFLOW_ONLY}><TaskWorkflowDetail /></DomainGate>} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        <FormValidationGuard />
      </BrowserRouter>
    </SystemUIProvider>
  )
}

export default App
