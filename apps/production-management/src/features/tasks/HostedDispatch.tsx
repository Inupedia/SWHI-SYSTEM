import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import {
  AppPage,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  PageHeader,
  Panel,
  SelectControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, FormField, Loading, PageCanvas, TableViewport } from '@swhi/system-ui/patterns'
import { useProduction } from '@/stores/production'
import { assignTaskRoles, loadDispatchTasks } from '@/services/enterprise-dispatch'
import { loadTeamUsers } from '@/services/enterprise-team'
import type { PlanTreeRow } from '@/services/enterprise-planning'
import type { EnterpriseUserOption } from '@/services/enterprise-archiving'

export function HostedDispatch() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tasks, setTasks] = useState<PlanTreeRow[]>([])
  const [users, setUsers] = useState<EnterpriseUserOption[]>([])
  const [selected, setSelected] = useState<PlanTreeRow | null>(null)
  const [designUserId, setDesignUserId] = useState('')
  const [checkUserId, setCheckUserId] = useState('')
  const [reviewUserId, setReviewUserId] = useState('')
  const [busy, setBusy] = useState(false)
  const userOptions = [{ value: '', label: '请选择人员' }, ...users.map((user) => ({ value: user.userId, label: user.nickName || user.userName || user.userId }))]

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const [taskRows, userRows] = await Promise.all([loadDispatchTasks(projectId), loadTeamUsers()])
      setTasks(taskRows)
      setUsers(userRows)
    } catch (cause) {
      setError(messageOf(cause, '任务派工加载失败，请稍后重试。'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [projectId])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!selected?.id) return
    setBusy(true)
    try {
      await assignTaskRoles({ taskNodeId: selected.id, designUserId, checkUserId, reviewUserId })
      setSelected(null)
      notify.success('已指定设计、校核、审查人员')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '派工失败'))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return <AppPage layout="viewport"><PageCanvas><Loading /></PageCanvas></AppPage>
  }
  if (error) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="任务派工加载失败" detail={error} action={<Button size="sm" variant="outline" onClick={() => void reload()}>重试</Button>} />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader title="任务分解与派工" description={project?.name} />
      <Panel className="min-h-0 overflow-hidden">
        <TableViewport aria-label="设计子任务派工">
          {tasks.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>子任务</TableHead>
                  <TableHead>计划完成</TableHead>
                  <TableHead>办理状态</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tasks.map((task) => (
                  <TableRow key={task.id}>
                    <TableCell>{task.nodeName || '未命名任务'}</TableCell>
                    <TableCell>{task.plannedEndDate || '—'}</TableCell>
                    <TableCell>{task.handleStatus || '待派工'}</TableCell>
                    <TableCell className="text-right">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(task)}>指定人员</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : <Empty title="暂无设计子任务" detail="请先在项目策划中创建工作包和子任务。" />}
        </TableViewport>
      </Panel>
      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null) }}>
        <DialogContent footer={<DialogFooter><Button type="submit" form="dispatch-form" disabled={busy}>保存派工</Button></DialogFooter>}>
          <DialogHeader>
            <DialogTitle>指定设计、校核、审查人</DialogTitle>
            <DialogDescription className="sr-only">为当前子任务指定三名不同人员。</DialogDescription>
          </DialogHeader>
          <form id="dispatch-form" className="space-y-3" onSubmit={(event) => void submit(event)}>
            <FormField label="设计人">
              <SelectControl label="设计人" width="full" value={designUserId} onChange={setDesignUserId} options={userOptions} />
            </FormField>
            <FormField label="校核人">
              <SelectControl label="校核人" width="full" value={checkUserId} onChange={setCheckUserId} options={userOptions} />
            </FormField>
            <FormField label="审查人">
              <SelectControl label="审查人" width="full" value={reviewUserId} onChange={setReviewUserId} options={userOptions} />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>
    </AppPage>
  )
}
