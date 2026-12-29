import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import {
  AppPage,
  Button,
  Input,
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
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import { useProduction } from '@/stores/production'
import {
  addSurveyRecord,
  loadSurveyNotifyLogs,
  loadSurveyPackages,
  loadSurveyRecords,
  notifySurveyAgain,
  saveSurveyAssignees,
} from '@/services/enterprise-survey'
import { loadTeamUsers } from '@/services/enterprise-team'
import type { PlanTreeRow } from '@/services/enterprise-planning'
import type { EnterpriseUserOption } from '@/services/enterprise-archiving'
import type { PmSurveyNotifyLogVo, PmSurveyRecordVo } from '@swhi/api-client/legacy/enterprise-pm'

export function HostedSurvey() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [packages, setPackages] = useState<PlanTreeRow[]>([])
  const [users, setUsers] = useState<EnterpriseUserOption[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [userId, setUserId] = useState('')
  const [logs, setLogs] = useState<PmSurveyNotifyLogVo[]>([])
  const [records, setRecords] = useState<PmSurveyRecordVo[]>([])
  const [location, setLocation] = useState('')
  const [content, setContent] = useState('')
  const [ossIds, setOssIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const selected = packages.find((item) => item.id === selectedId) ?? packages[0]

  async function reload(planNodeId = selectedId) {
    setLoading(true)
    setError('')
    try {
      const [packageRows, userRows] = await Promise.all([loadSurveyPackages(projectId), loadTeamUsers()])
      setPackages(packageRows)
      setUsers(userRows)
      const currentId = planNodeId || packageRows[0]?.id || ''
      setSelectedId(currentId)
      if (currentId) {
        const [logRows, recordPage] = await Promise.all([loadSurveyNotifyLogs(currentId), loadSurveyRecords(currentId)])
        setLogs(logRows)
        setRecords(recordPage.rows)
      } else {
        setLogs([])
        setRecords([])
      }
    } catch (cause) {
      setError(messageOf(cause, '踏勘管理加载失败，请稍后重试。'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload('')
  }, [projectId])

  async function assign() {
    if (!selected?.id || !userId) return
    setBusy(true)
    try {
      await saveSurveyAssignees({
        planNodeId: selected.id,
        specialtyValue: selected.specialtyValues || '',
        userIds: [userId],
      })
      notify.success('已选择踏勘人员并发送第 1 次通知')
      await reload(selected.id)
    } catch (cause) {
      notify.error(messageOf(cause, '保存踏勘人员失败'))
    } finally {
      setBusy(false)
    }
  }

  async function submitRecord(event: FormEvent) {
    event.preventDefault()
    if (!selected?.id) return
    setBusy(true)
    try {
      await addSurveyRecord({
        planNodeId: selected.id,
        specialtyValue: selected.specialtyValues,
        location,
        content,
        ossId: ossIds[0],
      })
      setLocation('')
      setContent('')
      setOssIds([])
      notify.success('已提交踏勘记录')
      await reload(selected.id)
    } catch (cause) {
      notify.error(messageOf(cause, '提交踏勘记录失败'))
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
        <Empty fill title="踏勘管理加载失败" detail={error} action={<Button size="sm" variant="outline" onClick={() => void reload()}>重试</Button>} />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader title="现场服务" description={project?.name} />
      {!packages.length ? (
        <Empty title="暂无踏勘工作包" detail="请先在项目策划中创建踏勘工作包。" />
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <Panel className="overflow-auto p-3">
            {packages.map((item) => (
              <Button
                key={item.id}
                type="button"
                variant="ghost"
                className={`mb-1 h-auto w-full justify-start px-2 py-1.5 text-left ${selected?.id === item.id ? 'bg-accent' : ''}`}
                onClick={() => {
                  setSelectedId(item.id ?? '')
                  void reload(item.id ?? '')
                }}
              >
                {item.nodeName || '踏勘工作包'}
              </Button>
            ))}
          </Panel>
          <div className="space-y-4">
            <Panel className="space-y-3 p-4">
              <FormField label="踏勘人员">
                <SelectControl
                  label="踏勘人员"
                  width="full"
                  value={userId}
                  onChange={setUserId}
                  options={[{ value: '', label: '请选择人员' }, ...users.map((user) => ({ value: user.userId, label: user.nickName || user.userName || user.userId }))]}
                />
              </FormField>
              <div className="flex gap-2">
                <Button type="button" disabled={busy || !userId} onClick={() => void assign()}>保存人员并通知</Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !selected?.id}
                  onClick={() => {
                    if (!selected?.id) return
                    void notifySurveyAgain(selected.id, selected.specialtyValues).then(async () => {
                      notify.success('已发送再次踏勘通知')
                      await reload(selected.id)
                    }).catch((cause) => notify.error(messageOf(cause, '再次通知失败')))
                  }}
                >
                  再次通知
                </Button>
              </div>
              <TableViewport aria-label="踏勘通知记录">
                {logs.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>轮次</TableHead>
                        <TableHead>通知人</TableHead>
                        <TableHead>时间</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {logs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell>{log.notifyRound ?? '—'}</TableCell>
                          <TableCell>{log.triggerUserName || '—'}</TableCell>
                          <TableCell>{log.notifyTime || '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : <Empty title="暂无通知记录" />}
              </TableViewport>
            </Panel>
            <Panel className="space-y-3 p-4">
              <form className="space-y-3" onSubmit={(event) => void submitRecord(event)}>
                <FormField label="踏勘地点" htmlFor="survey-location">
                  <Input id="survey-location" value={location} onChange={(event) => setLocation(event.target.value)} />
                </FormField>
                <FormField label="踏勘内容" htmlFor="survey-content">
                  <Input id="survey-content" value={content} onChange={(event) => setContent(event.target.value)} />
                </FormField>
                <EnterpriseAttachmentField
                  ossIds={ossIds}
                  onChange={setOssIds}
                  projectId={projectId}
                  projectName={project?.name}
                  projectCode={project?.code}
                  category="basic_data"
                  purpose="reference"
                  businessType="pm.survey.record"
                  businessId={selected?.id}
                  multiple={false}
                  label="踏勘附件"
                />
                <Button type="submit" disabled={busy}>提交踏勘记录</Button>
              </form>
              <TableViewport aria-label="踏勘记录">
                {records.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>地点</TableHead>
                        <TableHead>内容</TableHead>
                        <TableHead>时间</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {records.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell>{row.location || '—'}</TableCell>
                          <TableCell>{row.content || '—'}</TableCell>
                          <TableCell>{row.surveyTime || '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : <Empty title="暂无踏勘记录" />}
              </TableViewport>
            </Panel>
          </div>
        </div>
      )}
    </AppPage>
  )
}
