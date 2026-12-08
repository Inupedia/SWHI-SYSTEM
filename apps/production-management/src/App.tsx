import { lazy, useEffect } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom'
import { LazyMotion, MotionConfig } from '@swhi/system-ui/motion'
import { AnimateUIProvider } from '@swhi/system-ui/motion'
import { motionTransitions } from '@swhi/system-ui/lib/motion'
import { Shell, NotFound } from './app/Shell'
import { useProduction } from './stores/production'
import { canAccessProjectStage } from './services/production'
import { Button } from '@swhi/system-ui/ui/button'
import { TooltipProvider } from '@swhi/system-ui/ui/tooltip'
import { Toaster } from '@swhi/system-ui/ui/sonner'
import { FormValidationGuard } from './app/FormValidationGuard'
import { ConfirmProvider } from '@swhi/system-ui/patterns/confirm-dialog'
import { Empty } from '@swhi/system-ui/patterns/patterns'
import { Workbench } from './features/Workbench'
import { SystemSdkBridge } from './integration/SystemSdkBridge'

const loadMotionFeatures = () => import('./app/motion-features').then((module) => module.default)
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
  const { projectId, stageId } = useParams()
  const actorId = useProduction((state) => state.actorId)
  if (!projectId || !stageId || !canAccessProjectStage(projectId, stageId, actorId)) {
    return (
      <div className="p-5 lg:p-7">
        <Empty
          title="没有该项目阶段的访问权限"
          detail="当前演示身份没有项目成员、任务任命或有效委派范围。"
          action={
            <Button asChild variant="outline">
              <Link to="/projects">返回授权项目</Link>
            </Button>
          }
        />
      </div>
    )
  }
  return <Outlet />
}

function App() {
  const load = useProduction((s) => s.load)
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    const root = document.documentElement
    // A select can inherit :focus-visible when restoring focus from its popup.
    const markPointerInput = () => root.setAttribute('data-pointer-input', '')
    const markKeyboardInput = (event: KeyboardEvent) => {
      if (!event.altKey && !event.ctrlKey && !event.metaKey) root.removeAttribute('data-pointer-input')
    }
    document.addEventListener('pointerdown', markPointerInput, true)
    document.addEventListener('keydown', markKeyboardInput, true)
    return () => {
      document.removeEventListener('pointerdown', markPointerInput, true)
      document.removeEventListener('keydown', markKeyboardInput, true)
      root.removeAttribute('data-pointer-input')
    }
  }, [])
  return (
    <MotionConfig reducedMotion="user" transition={motionTransitions.feedback}>
      <AnimateUIProvider reducedMotion="user" tempo={0.8}>
        <LazyMotion features={loadMotionFeatures}>
          <TooltipProvider delayDuration={240}>
            <ConfirmProvider>
              <BrowserRouter>
                <SystemSdkBridge />
                <Routes>
                  <Route index element={<Navigate to="/workbench" replace />} />
                  <Route element={<Shell />}>
                    {import.meta.env.DEV && <Route path="_design-system" element={<ComponentShowcase />} />}
                    <Route path="workbench" element={<Workbench />} />
                    <Route path="hours" element={<PersonalHours />} />
                    <Route path="hours-review" element={<HoursReview />} />
                    <Route path="map" element={<ProjectMapIndex />} />
                    <Route path="settings" element={<SystemAdministration />} />
                    <Route path="projects" element={<Projects />} />
                    <Route path="applications" element={<Applications />} />
                    <Route path="applications/new" element={<ApplicationDetail />} />
                    <Route path="applications/:applicationId" element={<ApplicationDetail />} />
                    <Route path="resources" element={<Workload />} />
                    <Route path="projects/:projectId/stages/:stageId" element={<ProjectScopeGate />}>
                      <Route index element={<Navigate to="overview" replace />} />
                      <Route path="tasks" element={<TaskDispatch />} />
                      <Route path="execution" element={<TaskExecution />} />
                      <Route path="collaboration" element={<Collaboration />} />
                      <Route path="field-service" element={<FieldService />} />
                      <Route path="commercial" element={<Commercial />} />
                      <Route path="outsourcing" element={<Outsourcing />} />
                      <Route path="closeout" element={<DeliveryCloseout />} />
                      <Route path="forms" element={<StandardForms />} />
                      <Route path="forms/:formNo" element={<StandardFormDetail />} />
                      <Route path="map" element={<ProjectMap />} />
                      <Route path="planning" element={<ProjectPlanning />} />
                      <Route path="progress" element={<Progress />} />
                      <Route path="materials" element={<Materials />} />
                      <Route path="team" element={<Team />} />
                      <Route path="overview" element={<ProjectOverview />} />
                      <Route path="tasks/:taskId" element={<TaskWorkflowDetail />} />
                    </Route>
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
                <FormValidationGuard />
                <Toaster position="top-center" offset={{ top: 68 }} mobileOffset={{ top: 64, left: 12, right: 12 }} />
              </BrowserRouter>
            </ConfirmProvider>
          </TooltipProvider>
        </LazyMotion>
      </AnimateUIProvider>
    </MotionConfig>
  )
}

export default App
