import { useState, type FormEvent } from 'react'
import { BellRing, Camera, Check, Compass, FileText, Plus, Send, Users } from '@swhi/system-ui/icons'
import {
  DetailPlaceholder,
  Empty,
  KeyValue,
  Panel,
  SectionHeading,
  Select,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { SelectionList, SelectionListEmpty, SelectionRow } from '@swhi/system-ui/patterns/selection-list'
import { WorkspaceSplit } from '@swhi/system-ui/patterns/workspace'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Button } from '@swhi/system-ui/ui/button'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { FileInput } from '@swhi/system-ui/ui/file-input'
import { Input } from '@swhi/system-ui/ui/input'
import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import {
  configureSurveyMembers,
  createSurveyAssignment,
  listSurveyAssignments,
  saveSurveyRecord,
  triggerOneClickSurvey,
} from '@/services/v12-workflows'
import type { Discipline, Person, WorkflowFile } from '@/types/domain'

const PRESET_SURVEY_ATTACHMENTS: Array<{ filename: string; size: number; changeNote: string }> = [
  { filename: '坝址踏勘点位照片集_样例.zip', size: 2_450_000, changeNote: '预置样例附件' },
  { filename: '外业踏勘记录表_样例.pdf', size: 680_000, changeNote: '预置样例附件' },
]

export function SurveyTabPanel({
  projectId,
  stageId,
  projectLeadId,
  actorId,
  people,
  disciplines,
  search,
}: {
  projectId: string
  stageId: string
  projectLeadId: string
  actorId: string
  people: Person[]
  disciplines: Discipline[]
  search: string
}) {
  const [version, setVersion] = useState(0)
  const surveys = listSurveyAssignments(projectId, stageId)
  const filtered = surveys.filter((item) => {
    const q = search.trim().toLocaleLowerCase()
    if (!q) return true
    const discName = disciplines.find((d) => d.id === item.disciplineId)?.name ?? ''
    return `${item.title} ${discName} ${item.status}`.toLocaleLowerCase().includes(q)
  })
  const [selectedId, setSelectedId] = useState('')
  const active = filtered.find((item) => item.id === selectedId) ?? filtered[0]

  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDisciplineId, setNewDisciplineId] = useState(disciplines[0]?.id ?? 'geo')
  const [newStart, setNewStart] = useState('')
  const [newEnd, setNewEnd] = useState('')

  const [memberDraft, setMemberDraft] = useState<string[] | null>(null)
  const [notifNote, setNotifNote] = useState('')
  const [oneClickNote, setOneClickNote] = useState('')

  const [recordDate, setRecordDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [recordLocation, setRecordLocation] = useState('')
  const [recordWeather, setRecordWeather] = useState('晴')
  const [recordFindings, setRecordFindings] = useState('')
  const [recordConclusions, setRecordConclusions] = useState('')
  const [recordFiles, setRecordFiles] = useState<WorkflowFile[]>([])

  const peopleById = new Map(people.map((p) => [p.id, p.name]))
  const discById = new Map(disciplines.map((d) => [d.id, d.name]))
  const isChiefLead = actorId === projectLeadId
  const currentMembers = memberDraft ?? active?.memberIds ?? []

  // Reference version to satisfy lint without unused warning
  void version

  const refresh = () => setVersion((v) => v + 1)

  const handleCreateSurvey = (event: FormEvent) => {
    event.preventDefault()
    try {
      const created = createSurveyAssignment(
        projectId,
        stageId,
        { disciplineId: newDisciplineId, title: newTitle, plannedStart: newStart, plannedEnd: newEnd },
        actorId,
      )
      setNewTitle('')
      setCreating(false)
      setSelectedId(created.id)
      setMemberDraft(null)
      refresh()
      notify.success('已新增踏勘事项', { description: '请由专业负责人配置本专业踏勘人员并发送第一次通知。' })
    } catch (error) {
      notify.error(messageOf(error, '新增踏勘事项失败'))
    }
  }

  const handleSaveMembers = () => {
    if (!active) return
    try {
      configureSurveyMembers(active.id, currentMembers, notifNote, actorId)
      setNotifNote('')
      setMemberDraft(null)
      refresh()
      notify.success('已保存踏勘人员并记录第一次通知', {
        description: `通知接收人：${currentMembers.map((id) => peopleById.get(id) ?? id).join('、')}（模拟记录，本期不实际推送）。`,
      })
    } catch (error) {
      notify.error(messageOf(error, '保存踏勘人员失败'))
    }
  }

  const handleOneClickSurvey = () => {
    if (!active) return
    try {
      triggerOneClickSurvey(active.id, oneClickNote, actorId)
      setOneClickNote('')
      refresh()
      notify.success('已触发「一键踏勘」第二次通知', {
        description: '两次通知关联同一踏勘工作包，未重复建包（模拟记录）。',
      })
    } catch (error) {
      notify.error(messageOf(error, '一键踏勘触发失败'))
    }
  }

  const handleSaveRecord = (event: FormEvent) => {
    event.preventDefault()
    if (!active) return
    try {
      saveSurveyRecord(
        active.id,
        {
          surveyDate: recordDate,
          location: recordLocation,
          weather: recordWeather,
          findings: recordFindings,
          conclusions: recordConclusions,
          attachments: recordFiles,
        },
        actorId,
      )
      refresh()
      notify.success('踏勘记录已保存', { description: '已独立归档于踏勘页，与工程设代日志分开管理。' })
    } catch (error) {
      notify.error(messageOf(error, '保存踏勘记录失败'))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/25 px-3.5 py-2 text-supporting text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Compass size={14} className="text-primary" aria-hidden="true" />
          踏勘记录与工程设代日志分开管理；专业负责人配置人员发第一次通知，设总「一键踏勘」发第二次通知（同一事项不重复建包）。
        </span>
        <Button type="button" variant="outline" size="xs" className="gap-1" onClick={() => setCreating((v) => !v)}>
          <Plus size={13} />
          {creating ? '取消新增' : '新增踏勘事项'}
        </Button>
      </div>

      <WorkspaceSplit className="min-h-0 flex-1">
        <SelectionList
          title="踏勘工作包"
          count={`${filtered.length} 项`}
          icon={<Compass />}
          ariaLabel="踏勘工作包列表"
          empty={
            filtered.length ? undefined : (
              <SelectionListEmpty
                title="暂无踏勘事项"
                detail="项目策划发布「踏勘」类型工作包后会自动汇入，也可手动新增。"
              />
            )
          }
        >
          {filtered.map((item) => (
            <SelectionRow
              key={item.id}
              selected={!creating && active?.id === item.id}
              onClick={() => {
                setCreating(false)
                setSelectedId(item.id)
                setMemberDraft(null)
              }}
              overline={
                <>
                  <span>{discById.get(item.disciplineId) ?? item.disciplineId}</span>
                  <span className="ml-auto">
                    <Status value={item.status} />
                  </span>
                </>
              }
              title={item.title}
              meta={`专业负责人：${peopleById.get(item.leadId) ?? '待定'} · 已配 ${item.memberIds.length} 人`}
              footer={`已记录 ${item.notifications.length} 次通知${item.plannedEnd ? ` · 计划至 ${item.plannedEnd}` : ''}`}
            />
          ))}
        </SelectionList>

        <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-5 p-4">
            {creating ? (
              <form className="space-y-4" onSubmit={handleCreateSurvey}>
                <SectionHeading title="新增踏勘事项" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="踏勘名称" htmlFor="survey-new-title" required className="sm:col-span-2">
                    <Input
                      id="survey-new-title"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="例如：水库坝址与溢洪道联合外业踏勘"
                    />
                  </FormField>
                  <Select
                    label="责任专业"
                    value={newDisciplineId}
                    onChange={setNewDisciplineId}
                    options={disciplines.map((d) => ({ value: d.id, label: d.name }))}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <FormField label="计划开始" htmlFor="survey-new-start">
                      <DatePicker id="survey-new-start" value={newStart} onChange={setNewStart} />
                    </FormField>
                    <FormField label="计划结束" htmlFor="survey-new-end">
                      <DatePicker id="survey-new-end" value={newEnd} onChange={setNewEnd} />
                    </FormField>
                  </div>
                </div>
                <Button type="submit">创建踏勘事项</Button>
              </form>
            ) : active ? (
              <>
                <div className="space-y-2 border-b border-border pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-section-title font-semibold text-foreground">{active.title}</h2>
                    <Status value={active.status} />
                    <ToneBadge tone="neutral">{discById.get(active.disciplineId) ?? active.disciplineId}专业</ToneBadge>
                  </div>
                  <dl className="grid gap-3 pt-1 sm:grid-cols-3">
                    <KeyValue label="专业负责人">{peopleById.get(active.leadId) ?? '待定'}</KeyValue>
                    <KeyValue label="来源工作包">{active.sourceWorkPackageId ? '已关联策划工作包' : '阶段专项踏勘'}</KeyValue>
                    <KeyValue label="计划周期">
                      <span className="tabular">{active.plannedStart || '—'} 至 {active.plannedEnd || '—'}</span>
                    </KeyValue>
                  </dl>
                </div>

                {/* Step 1: Discipline lead configures personnel -> 1st notification */}
                <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <SectionHeading
                    level={3}
                    title="1. 配置本专业踏勘人员（触发第一次通知）"
                    icon={Users}
                    badge={<ToneBadge tone="info">已选 {currentMembers.length} 人</ToneBadge>}
                  />
                  <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                    {people.map((person) => {
                      const checked = currentMembers.includes(person.id)
                      return (
                        <label
                          key={person.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/80 bg-muted/20 px-2.5 py-2 text-supporting text-foreground"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(val) => {
                              const next = val === true
                                ? [...new Set([...currentMembers, person.id])]
                                : currentMembers.filter((id) => id !== person.id)
                              setMemberDraft(next)
                            }}
                          />
                          <span className="truncate">{person.name} · {person.department}</span>
                        </label>
                      )
                    })}
                  </div>
                  <FormField label="第一次通知说明（选填）" htmlFor="survey-notif-1-note">
                    <Input
                      id="survey-notif-1-note"
                      value={notifNote}
                      onChange={(e) => setNotifNote(e.target.value)}
                      placeholder="例如：请携带地质锤、无人机及水准仪"
                    />
                  </FormField>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" onClick={handleSaveMembers} className="gap-1.5">
                      <BellRing size={14} />
                      保存人员并记录第一次通知
                    </Button>
                  </div>
                </section>

                {/* Step 2: Chief Engineer "一键踏勘" -> 2nd notification */}
                <section className="space-y-3 rounded-xl border border-primary/25 bg-accent/25 p-4">
                  <SectionHeading
                    level={3}
                    title="2. 设总「一键踏勘」（触发第二次通知）"
                    icon={Send}
                    badge={
                      <ToneBadge tone={active.notifications.some((n) => n.round === 2) ? 'success' : 'warning'}>
                        {active.notifications.some((n) => n.round === 2) ? '已触发二次通知' : '待设总发起'}
                      </ToneBadge>
                    }
                  />
                  <p className="text-supporting text-muted-foreground">
                    对已配置的 {active.memberIds.length} 名踏勘人员（
                    {active.memberIds.map((id) => peopleById.get(id) ?? id).join('、') || '暂未配置'}
                    ）再次触发出发通知，两次通知关联同一工作包，不重复建包。
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={oneClickNote}
                      onChange={(e) => setOneClickNote(e.target.value)}
                      placeholder="一键踏勘出发指令或集合时间（选填）"
                      className="min-w-[220px] flex-1"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={!isChiefLead || !active.memberIds.length}
                      onClick={handleOneClickSurvey}
                      className="gap-1.5"
                    >
                      <Send size={14} />
                      一键踏勘
                    </Button>
                  </div>
                  {!isChiefLead && (
                    <p className="text-supporting text-muted-foreground">仅项目设总可执行「一键踏勘」。</p>
                  )}
                </section>

                {/* Notification history */}
                <section className="space-y-2">
                  <SectionHeading
                    level={3}
                    title="通知记录"
                    badge={<ToneBadge tone="neutral">{active.notifications.length} 条</ToneBadge>}
                  />
                  {active.notifications.length ? (
                    <ol className="space-y-2">
                      {active.notifications.map((log) => (
                        <li key={log.id} className="rounded-xl border border-border bg-card p-3 text-supporting">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <strong className="font-semibold text-foreground">
                              第 {log.round} 次通知 · {log.triggerLabel}
                            </strong>
                            <span className="tabular text-muted-foreground">
                              {log.sentAt.slice(0, 16).replace('T', ' ')}
                            </span>
                          </div>
                          <p className="mt-1 text-muted-foreground">
                            接收人：{log.recipientIds.map((id) => peopleById.get(id) ?? id).join('、')} · 发起人：{peopleById.get(log.triggeredBy) ?? log.triggeredBy}
                          </p>
                          <p className="mt-0.5 text-foreground">{log.note}</p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <Empty title="尚无通知记录" detail="配置踏勘人员并保存后将自动生成第一次模拟通知记录。" className="min-h-[110px]" />
                  )}
                </section>

                {/* Step 3: Survey record form (separate from 设代日志) */}
                <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <SectionHeading
                    level={3}
                    title="3. 踏勘记录与附件（独立于设代日志）"
                    icon={FileText}
                    badge={active.record ? <ToneBadge tone="success">已填报</ToneBadge> : <ToneBadge tone="neutral">待填报</ToneBadge>}
                  />
                  {active.record && (
                    <div className="rounded-lg border border-success/25 bg-success-soft/30 p-3 text-supporting">
                      <p className="font-medium text-foreground">
                        已提交记录：{active.record.surveyDate} · {active.record.location}（{active.record.weather}）
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{active.record.findings}</p>
                      {active.record.conclusions ? (
                        <p className="mt-1 text-foreground">结论建议：{active.record.conclusions}</p>
                      ) : null}
                      {active.record.attachments.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {active.record.attachments.map((file) => (
                            <ToneBadge key={file.id}>{file.filename}</ToneBadge>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <form className="space-y-3" onSubmit={handleSaveRecord}>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <FormField label="踏勘日期" htmlFor="survey-rec-date" required>
                        <DatePicker id="survey-rec-date" required value={recordDate} onChange={setRecordDate} />
                      </FormField>
                      <FormField label="踏勘地点／桩号" htmlFor="survey-rec-location" required>
                        <Input
                          id="survey-rec-location"
                          required
                          value={recordLocation}
                          onChange={(e) => setRecordLocation(e.target.value)}
                          placeholder="例如：左坝肩 K0+120"
                        />
                      </FormField>
                      <Select
                        label="天气"
                        value={recordWeather}
                        onChange={setRecordWeather}
                        options={['晴', '阴', '雨', '雪', '雾', '风'].map((v) => ({ value: v, label: v }))}
                      />
                    </div>
                    <FormField label="现场踏勘情况" htmlFor="survey-rec-findings" required>
                      <Textarea
                        id="survey-rec-findings"
                        required
                        value={recordFindings}
                        onChange={(e) => setRecordFindings(e.target.value)}
                        placeholder="记录地形地质特征、既有建筑物状况及现场核查要点"
                      />
                    </FormField>
                    <FormField label="踏勘结论与后续建议" htmlFor="survey-rec-conclusions">
                      <Textarea
                        id="survey-rec-conclusions"
                        value={recordConclusions}
                        onChange={(e) => setRecordConclusions(e.target.value)}
                        placeholder="说明对设计方案或补勘工作的建议"
                      />
                    </FormField>
                    <FormField label={<><Camera size={13} aria-hidden="true" /> 踏勘附件（本地文件或预置样例）</>} htmlFor="survey-rec-files">
                      <div className="space-y-2">
                        <FileInput
                          id="survey-rec-files"
                          multiple
                          onChange={(e) => {
                            const picked = Array.from(e.target.files ?? []).map((f, idx) => ({
                              id: `survey-file-${Date.now()}-${idx}`,
                              filename: f.name,
                              versionNo: 'V1',
                              size: f.size,
                              uploadedBy: actorId,
                              uploadedAt: new Date().toISOString(),
                              changeNote: '本地选择附件',
                            }))
                            if (picked.length) setRecordFiles((prev) => [...prev, ...picked])
                          }}
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-supporting text-muted-foreground">预置样例：</span>
                          {PRESET_SURVEY_ATTACHMENTS.map((sample) => (
                            <Button
                              key={sample.filename}
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() =>
                                setRecordFiles((prev) =>
                                  prev.some((f) => f.filename === sample.filename)
                                    ? prev
                                    : [
                                        ...prev,
                                        {
                                          id: `sample-${sample.filename}`,
                                          filename: sample.filename,
                                          versionNo: 'V1',
                                          size: sample.size,
                                          uploadedBy: actorId,
                                          uploadedAt: new Date().toISOString(),
                                          changeNote: sample.changeNote,
                                        },
                                      ],
                                )
                              }
                            >
                              + {sample.filename}
                            </Button>
                          ))}
                        </div>
                        {recordFiles.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {recordFiles.map((file) => (
                              <ToneBadge key={file.id}>
                                {file.filename} · {Math.max(1, Math.round(file.size / 1024))} KB
                              </ToneBadge>
                            ))}
                          </div>
                        )}
                      </div>
                    </FormField>
                    <Button type="submit" className="gap-1.5">
                      <Check size={14} />
                      提交踏勘记录
                    </Button>
                  </form>
                </section>
              </>
            ) : (
              <DetailPlaceholder
                icon={<Compass size={22} strokeWidth={1.5} aria-hidden="true" />}
                title="选择一个踏勘事项"
                detail="配置专业踏勘人员、触发设总一键踏勘并填报独立踏勘记录。"
              />
            )}
          </ScrollArea>
        </Panel>
      </WorkspaceSplit>
    </div>
  )
}
