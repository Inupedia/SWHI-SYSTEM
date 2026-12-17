import { Fragment, lazy, useEffect } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom'
import { AppPage, Button, SystemUIProvider } from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { Shell, NotFound } from './app/Shell'
import { DomainGate } from './app/DataGate'
import type { DomainStoreKey } from './app/domain-stores'
import { useProduction } from './stores/production'
import { canAccessProjectStage } from './services/production'
import { FormValidationGuard } from './app/FormValidationGuard'
import { Workbench } from './features/Workbench'
import { SystemSdkBridge } from './integration/SystemSdkBridge'
import { useSystemHostStatus } from './integration/host-status'
import { EnterpriseDirectory, EnterpriseProjectPage } from './features/EnterpriseWorkspace'
import { EnterpriseReferences } from './features/EnterpriseReferences'

function EnterpriseSession({ children }: { children: React.ReactNode }) {
  const status = useSystemHostStatus(s => s.businessAuth)
  const userId = useSystemHostStatus(s => s.userSummary?.id)
  if (status === 'idle') return <p role="status">正在建立企业会话…</p>
  if (status !== 'authenticated') return <p role="alert">企业业务会话不可用，请重新打开生产管理。</p>
  return <Fragment key={userId}>{children}</Fragment>
}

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
const ComponentShowcase = lazy(() => import('./features/ComponentShowcase').then((module) => ({ default: module.ComponentShowcase })))

function ProjectScopeGate() {
  const hosted=useSystemHostStatus(s=>s.hosted)
  const { projectId, stageId } = useParams()
  const actorId = useProduction((state) => state.actorId)
  if(hosted) return <EnterpriseSession><EnterpriseProjectPage/></EnterpriseSession>
  if (!projectId || !stageId || !canAccessProjectStage(projectId, stageId, actorId)) {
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
  const hosted = useSystemHostStatus((s) => s.hosted)
  const load = useProduction((s) => s.load)
  useEffect(() => {
    if (!hosted) {
      void load()
    }
  }, [hosted, load])
  return (
    <SystemUIProvider>
      <BrowserRouter>
        <SystemSdkBridge />
        <Routes>
          <Route index element={<Navigate to="/workbench" replace />} />
          <Route element={<Shell />}>
            {import.meta.env.DEV && <Route path="_design-system" element={<ComponentShowcase />} />}
            <Route path="workbench" element={hosted ? <EnterpriseSession><EnterpriseDirectory kind="workbench" /></EnterpriseSession> : <DomainGate domains={PLANNING_ONLY}><Workbench /></DomainGate>} />
            <Route path="hours" element={hosted ? <EnterpriseSession><EnterpriseReferences key="hours" kind="hours" /></EnterpriseSession> : <DomainGate domains={OPERATIONS_ONLY}><PersonalHours /></DomainGate>} />
            <Route path="hours-review" element={hosted ? <EnterpriseSession><EnterpriseReferences key="hours-review" kind="hours-review" /></EnterpriseSession> : <DomainGate domains={OPERATIONS_ONLY}><HoursReview /></DomainGate>} />
            <Route path="map" element={hosted ? <EnterpriseSession><EnterpriseDirectory kind="map" /></EnterpriseSession> : <DomainGate domains={S8_ONLY}><ProjectMapIndex /></DomainGate>} />
            <Route path="settings" element={hosted ? <EnterpriseSession><HostedSettingsUnavailable /></EnterpriseSession> : <DomainGate domains={S8_ONLY}><SystemAdministration /></DomainGate>} />
            <Route path="projects" element={hosted ? <EnterpriseSession><EnterpriseDirectory kind="projects" /></EnterpriseSession> : <DomainGate domains={PLANNING_ONLY}><Projects /></DomainGate>} />
            <Route path="applications" element={hosted ? <EnterpriseSession><EnterpriseReferences key="applications" kind="applications" /></EnterpriseSession> : <Applications />} />
            <Route path="applications/new" element={hosted ? <Navigate to="/applications" replace /> : <ApplicationDetail />} />
            <Route path="applications/:applicationId" element={hosted ? <Navigate to="/applications" replace /> : <ApplicationDetail />} />
            <Route path="resources" element={hosted ? <EnterpriseSession><EnterpriseReferences key="resources" kind="resources" /></EnterpriseSession> : <DomainGate domains={PLANNING_AND_DISPATCH}><Workload /></DomainGate>} />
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
