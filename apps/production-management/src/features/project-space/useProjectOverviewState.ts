import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { notify } from '@swhi/system-ui'
import { currentPublishedPlan, planMilestones, planVersionNodes } from '@/app/planning-utils'
import { stagePath, taskSummary } from '@/app/utils'
import { canAccessProjectStage, canManageProject } from '@/services/production'
import { getLatestStageProgress } from '@/services/progress'
import type { NewStageInput, ProjectBasicsInput } from '@/services/projects'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import { useProgress } from '@/stores/progress'

export type OverviewView = 'overview' | 'basics' | 'team' | 'nodes' | 'tasks'

export function useProjectOverviewState() {
  const { projectId, stageId } = useParams()
  const data = useProduction((s) => s.data)
  const project = data?.projects.find((p) => p.id === projectId)
  const stage = data?.stages.find((s) => s.id === stageId && s.projectId === projectId)
  const actorId = useProduction((state) => state.actorId)
  const updateProjectBasics = useProduction((state) => state.updateProjectBasics)
  const addProjectStage = useProduction((state) => state.addProjectStage)
  const renameProjectStage = useProduction((state) => state.renameProjectStage)
  const planning = usePlanning((state) => state.data)
  const progressData = useProgress((state) => state.data)
  const enterpriseDicts = useEnterpriseArchiving((state) => state.dictionaries)
  const visit = useProduction((s) => s.visit)
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [editingBasics, setEditingBasics] = useState(false)

  const requestedViewParam = searchParams.get('view')
  const overviewView: OverviewView = (
    ['overview', 'basics', 'team', 'nodes', 'tasks'] as const
  ).includes(requestedViewParam as OverviewView)
    ? (requestedViewParam as OverviewView)
    : 'overview'

  function chooseOverviewView(next: OverviewView) {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        if (next === 'overview') params.delete('view')
        else params.set('view', next)
        return params
      },
      { replace: true },
    )
  }

  const basicsFormRef = useRef<HTMLFormElement>(null)
  const [stageEditor, setStageEditor] = useState<'add' | 'rename' | null>(null)
  const [basicsForm, setBasicsForm] = useState<ProjectBasicsInput>({
    name: '',
    type: '',
    subTypes: [],
    engineeringGrade: '待确定',
    engineeringScale: '',
    constructionNature: '新建',
    region: '',
    basin: '',
    location: '',
    customerContactName: '',
    customerContactPhone: '',
    projectScope: '',
    managementGoals: '',
    engineeringTraits: '',
  })
  const [stageForm, setStageForm] = useState<NewStageInput>({
    name: '',
    plannedStart: '',
    plannedEnd: '',
  })
  const [renameValue, setRenameValue] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const stageDialogReturnFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (project?.accessible && stage) visit(project.id)
  }, [project, stage, visit])

  useEffect(() => {
    if (editingBasics) basicsFormRef.current?.querySelector<HTMLInputElement>('input')?.focus()
  }, [editingBasics])

  const from =
    typeof location.state?.from === 'string' &&
    location.state.from.startsWith('/') &&
    !location.state.from.startsWith('//')
      ? location.state.from
      : '/projects'

  const closeStageEditor = () => {
    setStageEditor(null)
    setActionError('')
    if (stageEditor === 'add') setStageForm({ name: '', plannedStart: '', plannedEnd: '' })
    window.requestAnimationFrame(() => stageDialogReturnFocusRef.current?.focus())
  }

  function beginEditBasics() {
    if (!project) return
    setBasicsForm({
      name: project.name,
      type: project.type,
      subTypes: project.subTypes ?? [],
      engineeringGrade: project.engineeringGrade ?? '待确定',
      engineeringScale: project.engineeringScale ?? '待确定',
      constructionNature: project.constructionNature ?? '新建',
      region: project.region,
      basin: project.basin,
      location: project.location ?? '',
      customerContactName: project.customerContactName ?? '',
      customerContactPhone: project.customerContactPhone ?? '',
      projectScope: project.projectScope ?? '',
      managementGoals: project.managementGoals ?? '',
      engineeringTraits: project.engineeringTraits ?? '',
    })
    setActionError('')
    setEditingBasics(true)
  }

  async function saveBasics(event: FormEvent) {
    event.preventDefault()
    if (!project) return
    setActionBusy(true)
    setActionError('')
    try {
      await updateProjectBasics(project.id, basicsForm)
      setEditingBasics(false)
      notify.success('项目基础属性已保存')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '保存失败，请核对字段后重试。')
    } finally {
      setActionBusy(false)
    }
  }

  async function saveNewStage(event: FormEvent) {
    event.preventDefault()
    if (!project) return
    setActionBusy(true)
    setActionError('')
    try {
      const nextStage = await addProjectStage(project.id, stageForm)
      closeStageEditor()
      setStageForm({ name: '', plannedStart: '', plannedEnd: '' })
      notify.success(`已创建阶段「${nextStage.name}」`)
      navigate(stagePath(project.id, nextStage.id), { state: { from } })
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '新增阶段失败，请检查信息后重试。')
    } finally {
      setActionBusy(false)
    }
  }

  async function saveStageName(event: FormEvent) {
    event.preventDefault()
    if (!project || !stage) return
    setActionBusy(true)
    setActionError('')
    try {
      await renameProjectStage(project.id, stage.id, renameValue)
      closeStageEditor()
      notify.success('阶段名称已更新')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '阶段名称更新失败，请重试。')
    } finally {
      setActionBusy(false)
    }
  }

  const valid = Boolean(data && project && stage)
  const forbidden = Boolean(
    data && project && stage && !canAccessProjectStage(project.id, stage.id, actorId),
  )
  const summary = data && stage ? taskSummary(data, stage.id) : null
  const publishedPlan =
    project && stage ? currentPublishedPlan(planning, project.id, stage.id) : null
  const stageProgress =
    project && stage ? getLatestStageProgress(project.id, stage.id, progressData?.reports ?? []) : null
  const planRoot = planVersionNodes(planning, publishedPlan).find((node) => node.parentId === null)
  const milestones = planMilestones(planning, publishedPlan)
  const nextMilestone = milestones.find((milestone) => !milestone.done)
  const upcomingTasks = (summary?.tasks ?? [])
    .filter((task) => task.state !== '已完成')
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'))
    .slice(0, 5)
  const members = (data?.assignments ?? []).filter((a) =>
    (summary?.tasks ?? []).some((t) => t.id === a.taskId),
  )
  const people = (data?.people ?? []).filter((p) => members.some((a) => a.personId === p.id))
  const canEditProject = Boolean(
    project && canManageProject(project.id, actorId) && project.status !== '已关闭',
  )
  const returnView = new URLSearchParams(from.split('?')[1]?.split('#')[0]).get('view')
  const projectTitleView = returnView === 'cards' || returnView === 'table' ? returnView : 'list'

  return {
    data,
    project,
    stage,
    planning,
    enterpriseDicts,
    location,
    from,
    valid,
    forbidden,
    summary,
    publishedPlan,
    stageProgress,
    planRoot,
    milestones,
    nextMilestone,
    upcomingTasks,
    members,
    people,
    canEditProject,
    projectTitleView,
    overviewView,
    chooseOverviewView,
    editingBasics,
    setEditingBasics,
    basicsForm,
    setBasicsForm,
    basicsFormRef,
    stageEditor,
    setStageEditor,
    stageForm,
    setStageForm,
    renameValue,
    setRenameValue,
    actionError,
    setActionError,
    actionBusy,
    stageDialogReturnFocusRef,
    closeStageEditor,
    beginEditBasics,
    saveBasics,
    saveNewStage,
    saveStageName,
  }
}
