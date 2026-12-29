import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import {
  AppPage,
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  PageHeader,
  Panel,
  SegmentedControl,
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
import {
  confirmTimeAdjustment,
  handleTimeAdjustment,
  loadProgressGantt,
  loadTimeAdjustments,
  submitTimeAdjustment,
} from '@/services/enterprise-progress'
import type { PmTaskGanttRowVo, PmTimeAdjustmentVo } from '@swhi/api-client/legacy/enterprise-pm'

export function HostedProgress() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const [tab, setTab] = useState<'gantt' | 'adjust'>('gantt')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [gantt, setGantt] = useState<PmTaskGanttRowVo[]>([])
  const [rows, setRows] = useState<PmTimeAdjustmentVo[]>([])
  const [open, setOpen] = useState(false)
  const [planNodeId, setPlanNodeId] = useState('')
  const [reason, setReason] = useState('')
  const [proposedEndDate, setProposedEndDate] = useState('')
  const [busy, setBusy] = useState(false)

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const [ganttRows, adjustments] = await Promise.all([
        loadProgressGantt(projectId),
        loadTimeAdjustments(projectId),
      ])
      setGantt(ganttRows)
      setRows(adjustments.rows)
      setPlanNodeId((current) => current || ganttRows[0]?.id || '')
    } catch (cause) {
      setError(messageOf(cause, '进度与变更加载失败，请稍后重试。'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [projectId])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await submitTimeAdjustment({ planNodeId, reason, proposedEndDate })
      setOpen(false)
      setReason('')
      notify.success('已提交时间调整建议')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '提交时间调整失败'))
    } finally {
      setBusy(false)
    }
  }

  async function runAction(id: string, action: string) {
    try {
      if (action === '确认') await confirmTimeAdjustment(id)
      else await handleTimeAdjustment(id, action)
      notify.success(`已${action}时间调整`)
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '处理时间调整失败'))
    }
  }

  if (loading) {
    return <AppPage layout="viewport"><PageCanvas><Loading /></PageCanvas></AppPage>
  }
  if (error) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="进度与变更加载失败" detail={error} action={<Button size="sm" variant="outline" onClick={() => void reload()}>重试</Button>} />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="进度与变更"
        description={project?.name}
        actions={<Button type="button" onClick={() => setOpen(true)}>提出时间调整</Button>}
      />
      <SegmentedControl
        ariaLabel="进度与变更内容"
        value={tab}
        onValueChange={(value) => setTab(value as 'gantt' | 'adjust')}
        options={[
          { value: 'gantt', label: '计划进度' },
          { value: 'adjust', label: '时间调整' },
        ]}
      />
      <Panel className="min-h-0 overflow-hidden">
        <TableViewport aria-label={tab === 'gantt' ? '计划进度' : '时间调整'}>
          {tab === 'gantt' ? (
            gantt.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>节点</TableHead>
                    <TableHead>计划开始</TableHead>
                    <TableHead>计划完成</TableHead>
                    <TableHead>状态</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {gantt.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>{row.nodeName || '未命名节点'}</TableCell>
                      <TableCell>{row.plannedStartDate || '—'}</TableCell>
                      <TableCell>{row.plannedEndDate || '—'}</TableCell>
                      <TableCell>{row.handleStatus || (row.delayed ? '已延期' : '—')}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : <Empty title="暂无计划进度" detail="策划任务生成后会显示在这里。" />
          ) : rows.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>节点</TableHead>
                  <TableHead>原因</TableHead>
                  <TableHead>建议完成</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{row.nodeName || row.planNodeId || '—'}</TableCell>
                    <TableCell>{row.reason || '—'}</TableCell>
                    <TableCell>{row.proposedEndDate || '—'}</TableCell>
                    <TableCell>{row.status || '—'}</TableCell>
                    <TableCell className="space-x-1 text-right">
                      {row.id ? (
                        <>
                          <Button type="button" variant="ghost" size="sm" onClick={() => void runAction(row.id!, '采纳')}>采纳</Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => void runAction(row.id!, '退回')}>退回</Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => void runAction(row.id!, '转计划变更')}>转计划变更</Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => void runAction(row.id!, '生效')}>生效</Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => void runAction(row.id!, '确认')}>确认</Button>
                        </>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : <Empty title="暂无时间调整" detail="提出建议后会显示在这里。" />}
        </TableViewport>
      </Panel>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent footer={<DialogFooter><Button type="submit" form="time-adjust-form" disabled={busy}>提交建议</Button></DialogFooter>}>
          <DialogHeader>
            <DialogTitle>提出时间调整</DialogTitle>
            <DialogDescription className="sr-only">对策划节点提出时间调整建议。</DialogDescription>
          </DialogHeader>
          <form id="time-adjust-form" className="space-y-3" onSubmit={(event) => void submit(event)}>
            <FormField label="策划节点编号" htmlFor="time-adjust-node">
              <Input id="time-adjust-node" value={planNodeId} onChange={(event) => setPlanNodeId(event.target.value)} />
            </FormField>
            <FormField label="调整原因" htmlFor="time-adjust-reason">
              <Input id="time-adjust-reason" value={reason} onChange={(event) => setReason(event.target.value)} />
            </FormField>
            <FormField label="建议完成日期" htmlFor="time-adjust-end">
              <DatePicker id="time-adjust-end" value={proposedEndDate} onChange={setProposedEndDate} />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>
    </AppPage>
  )
}
