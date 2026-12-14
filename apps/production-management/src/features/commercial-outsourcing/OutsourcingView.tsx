import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowDownToLine,
  BriefcaseBusiness,
  ClipboardCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from '@swhi/system-ui/icons'
import { useShallow } from 'zustand/react/shallow'
import {
  AppPage,
  Button,
  ControlSizeProvider,
  DatePicker,
  PageHeader,
  PageToolbar,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  SelectControl,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  Empty,
  FormField,
  MetricCard,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns'
import { useOperations } from '@/stores/operations'
import { useProduction } from '@/stores/production'
import type { OutsourcingRecord } from '@/types/domain'
import type { OutsourcingDraftInput } from '@/services/outsourcing'
import { exportCsvFile, isLeafTask } from '@/app/utils'
import { OutsourcingDetailPanel } from './OutsourcingDetailPanel'
import { OutsourcingRequestDialog } from './OutsourcingRequestDialog'
import { initialOutsourcingDraft, money } from './shared'

export function Outsourcing() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const operations = useOperations((state) => state.data)
  const actions = useOperations(
    useShallow((state) => ({
      createOutsourcingDraft: state.createOutsourcingDraft,
      updateOutsourcingDraft: state.updateOutsourcingDraft,
      submitOutsourcingRequest: state.submitOutsourcingRequest,
      reviewOutsourcingProcurement: state.reviewOutsourcingProcurement,
      startOutsourcing: state.startOutsourcing,
      updateOutsourcingProgress: state.updateOutsourcingProgress,
      submitOutsourcingAcceptance: state.submitOutsourcingAcceptance,
      decideOutsourcingAcceptance: state.decideOutsourcingAcceptance,
      addSettlementReference: state.addSettlementReference,
      evaluateOutsourcing: state.evaluateOutsourcing,
    })),
  )

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const records =
    operations?.outsourcingRecords.filter((item) => item.projectId === projectId && item.stageId === stageId) ?? []
  const people = production?.people ?? []
  const disciplines = production?.disciplines ?? []
  const appointments =
    production?.teamAppointments.filter(
      (item) => item.projectId === projectId && item.stageId === stageId && item.active,
    ) ?? []

  const [creating, setCreating] = useState(false)
  const [editingDraftId, setEditingDraftId] = useState('')
  const outsourcingSearch = params.get('q') ?? ''
  const outsourcingStatus = params.get('status') ?? ''
  const outsourcingDiscipline = params.get('discipline') ?? ''
  const outsourcingDueDate = params.get('due') ?? ''

  const updateOutsourcingParam = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  const setOutsourcingSearch = (value: string) => updateOutsourcingParam('q', value)
  const setOutsourcingStatus = (value: string) => updateOutsourcingParam('status', value)
  const setOutsourcingDiscipline = (value: string) => updateOutsourcingParam('discipline', value)
  const setOutsourcingDueDate = (value: string) => updateOutsourcingParam('due', value)
  const selectOutsourcingRecord = (recordId: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('record', recordId)
        return next
      },
      { replace: true },
    )

  const firstLeadDiscipline =
    appointments.find((item) => item.personId === actorId && item.role === '专业负责人')?.disciplineId ??
    disciplines[0]?.id ??
    ''
  const [draft, setDraft] = useState<OutsourcingDraftInput>(() =>
    initialOutsourcingDraft(
      projectId,
      stageId,
      firstLeadDiscipline,
      people.find((item) => item.id !== actorId)?.id ?? '',
    ),
  )

  const filteredRecords = records.filter(
    (item) =>
      (!outsourcingSearch ||
        `${item.name} ${item.supplierRef} ${item.contractRef} ${item.procurementRef}`
          .toLowerCase()
          .includes(outsourcingSearch.toLowerCase())) &&
      (!outsourcingStatus || item.status === outsourcingStatus) &&
      (!outsourcingDiscipline || item.disciplineId === outsourcingDiscipline) &&
      (!outsourcingDueDate || item.dueDate === outsourcingDueDate),
  )
  const selected = filteredRecords.find((item) => item.id === params.get('record')) ?? filteredRecords[0]
  const isLead = Boolean(
    selected &&
      appointments.some(
        (item) =>
          item.personId === actorId && item.role === '专业负责人' && item.disciplineId === selected.disciplineId,
      ),
  )
  const department = people.find((person) => person.id === actorId)?.department
  const canReviewProcurement = department === '经营合同部' || department === '生产管理部'
  const isAcceptanceOwner = selected?.acceptanceOwnerId === actorId
  const canCreate = appointments.some((item) => item.personId === actorId && item.role === '专业负责人')
  const taskOptions =
    production?.tasks.filter(
      (task) =>
        task.projectId === projectId &&
        task.stageId === stageId &&
        task.disciplineId === draft.disciplineId &&
        isLeafTask(task, production.tasks),
    ) ?? []

  const run = (command: () => unknown, success: string): boolean => {
    try {
      command()
      notify.success(success)
      return true
    } catch (cause) {
      notify.error(messageOf(cause, '外协操作失败，请检查后重试。'))
      return false
    }
  }

  const startEdit = (record: OutsourcingRecord) => {
    setEditingDraftId(record.id)
    setDraft({
      projectId: record.projectId,
      stageId: record.stageId,
      disciplineId: record.disciplineId,
      qualityTaskId: record.qualityTaskId,
      acceptanceOwnerId: record.acceptanceOwnerId,
      name: record.name,
      scope: record.scope,
      reason: record.reason,
      budgetYuan: record.budgetYuan,
      contact: record.contact,
      method: record.method,
      customerConsent: record.customerConsent,
      customerConsentEvidence: record.customerConsentEvidence,
      dueDate: record.dueDate,
    })
    setCreating(true)
  }

  const saveRequest = (event: FormEvent) => {
    event.preventDefault()
    try {
      const record = editingDraftId
        ? actions.updateOutsourcingDraft(editingDraftId, actorId, draft)
        : actions.createOutsourcingDraft(actorId, draft)
      selectOutsourcingRecord(record.id)
      setEditingDraftId('')
      setCreating(false)
      notify.success(editingDraftId ? '外协需求已更新' : '外协需求草稿已创建')
    } catch (cause) {
      notify.error(messageOf(cause, '外协需求未保存。'))
    }
  }

  const submitRequest = () => {
    if (!selected) return
    run(() => actions.submitOutsourcingRequest(selected.id, actorId), '外协需求已提交采购与经营归口核对。')
  }

  const exportRecords = () => {
    const headers = [
      '外协名称',
      '专业',
      '供方引用',
      '采购结果',
      '合同引用',
      '期限',
      '预算(CNY)',
      '进度',
      '验收状态',
      '外部结算引用',
    ]
    const rows = filteredRecords.map((item) => [
      item.name,
      disciplines.find((discipline) => discipline.id === item.disciplineId)?.name ?? '',
      item.supplierRef,
      item.procurementRef,
      item.contractRef,
      item.dueDate,
      String(item.budgetYuan),
      `${item.progress}%`,
      item.status,
      item.settlementRef ?? '',
    ])
    exportCsvFile('项目外协清单.csv', headers, rows)
    notify.info('已导出项目外协清单 CSV')
  }

  if (!production || !operations || !project || !stage) {
    return (
      <AppPage layout="viewport">
        <Empty
          title="项目或阶段不可用"
          detail="请从有权项目的阶段空间重新进入外协管理。"
          action={
            <Button asChild>
              <Link to="/projects">返回全部项目</Link>
            </Button>
          }
        />
      </AppPage>
    )
  }

  const extraFilterCount = [outsourcingDiscipline, outsourcingDueDate].filter(Boolean).length
  const totalFilterCount = [outsourcingStatus, outsourcingDiscipline, outsourcingDueDate].filter(Boolean).length

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="分包与外协"
        actions={
          <>
            <Button type="button" variant="outline" onClick={exportRecords}>
              <ArrowDownToLine size={14} />
              导出外协清单
            </Button>
            <Button
              type="button"
              disabled={!canCreate}
              onClick={() => {
                setEditingDraftId('')
                setDraft(
                  initialOutsourcingDraft(
                    projectId,
                    stageId,
                    firstLeadDiscipline,
                    people.find((item) => item.id !== actorId)?.id ?? '',
                  ),
                )
                setCreating((value) => !value)
              }}
            >
              <Plus size={14} />
              新增外协需求
            </Button>
          </>
        }
      />

      <div className="shrink-0">
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard compact label="阶段外协记录" value={records.length} icon={BriefcaseBusiness} tone="brand" />
          <MetricCard
            compact
            label="待指定人验收"
            value={records.filter((item) => item.status === '待验收').length}
            icon={ClipboardCheck}
            tone="info"
          />
          <MetricCard
            compact
            label="整改复验中"
            value={records.filter((item) => item.status === '整改中').length}
            icon={RefreshCw}
            tone="warning"
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 px-0.5 text-supporting text-muted-foreground">
        <ShieldCheck size={14} className="shrink-0" aria-hidden="true" />
        <span className="text-pretty">验收通过不代表结算或付款；供方信用结果仍归采购系统维护。</span>
      </div>

      <PageToolbar
        variant="standalone"
        search={
          <SearchInput
            id="outsourcing-search"
            aria-label="搜索外协记录"
            placeholder="名称、供方或合同"
            value={outsourcingSearch}
            onValueChange={setOutsourcingSearch}
            className="w-full sm:w-64"
          />
        }
        filters={
          <>
            <SelectControl
              label="执行状态"
              width="compact"
              value={outsourcingStatus}
              onChange={setOutsourcingStatus}
              options={[
                { value: '', label: '全部状态' },
                ...[
                  '需求草稿',
                  '归口核对中',
                  '需求退回',
                  '需求已批准',
                  '执行中',
                  '待验收',
                  '整改中',
                  '验收通过',
                  '已评价',
                ].map((value) => ({ value, label: value })),
              ]}
            />
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" className="gap-1.5">
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  更多筛选
                  {extraFilterCount > 0 ? (
                    <span className="rounded-full bg-primary/15 px-1.5 text-supporting font-medium tabular text-primary">
                      {extraFilterCount}
                    </span>
                  ) : null}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 space-y-3 p-4">
                <ControlSizeProvider value="default">
                  <FormField label="责任专业">
                    <SelectControl
                      label="责任专业筛选"
                      width="full"
                      value={outsourcingDiscipline}
                      onChange={setOutsourcingDiscipline}
                      options={[
                        { value: '', label: '全部专业' },
                        ...disciplines.map((item) => ({ value: item.id, label: item.name })),
                      ]}
                    />
                  </FormField>
                  <FormField label="成果期限" htmlFor="outsourcing-due-date">
                    <DatePicker
                      id="outsourcing-due-date"
                      value={outsourcingDueDate}
                      onChange={setOutsourcingDueDate}
                    />
                  </FormField>
                  {totalFilterCount > 0 ? (
                    <div className="flex justify-end border-t border-border pt-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setOutsourcingStatus('')
                          setOutsourcingDiscipline('')
                          setOutsourcingDueDate('')
                        }}
                      >
                        重置筛选
                      </Button>
                    </div>
                  ) : null}
                </ControlSizeProvider>
              </PopoverContent>
            </Popover>
          </>
        }
      />

      <OutsourcingRequestDialog
        open={creating}
        editingDraftId={editingDraftId}
        draft={draft}
        actorId={actorId}
        disciplines={disciplines}
        appointments={appointments}
        people={people}
        taskOptions={taskOptions}
        onOpenChange={(open) => {
          setCreating(open)
          if (!open) setEditingDraftId('')
        }}
        onChangeDraft={setDraft}
        onSubmit={saveRequest}
      />

      <WorkspaceSplit>
        <SelectionList
          title="外协记录"
          count={`${filteredRecords.length} 项`}
          icon={<BriefcaseBusiness />}
          ariaLabel="外协记录列表"
          empty={
            filteredRecords.length ? undefined : (
              <SelectionListEmpty
                title={records.length ? '没有符合条件的外协记录' : '暂无外协记录'}
                detail={records.length ? '可清除筛选后重试。' : '由专业负责人按需新增外协需求。'}
                action={
                  records.length ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setParams(
                          (current) => {
                            const next = new URLSearchParams(current)
                            for (const key of ['q', 'status', 'discipline', 'due']) next.delete(key)
                            return next
                          },
                          { replace: true },
                        )
                      }
                    >
                      清除筛选
                    </Button>
                  ) : undefined
                }
              />
            )
          }
        >
          {filteredRecords.map((record) => (
            <SelectionRow
              key={record.id}
              onClick={() => selectOutsourcingRecord(record.id)}
              selected={selected?.id === record.id}
              title={record.name}
              status={<Status value={record.status} />}
              meta={`${disciplines.find((item) => item.id === record.disciplineId)?.name} · ${money(record.budgetYuan)}`}
              footer={`期限 ${record.dueDate} · 进度 ${record.progress}%`}
            />
          ))}
        </SelectionList>

        <OutsourcingDetailPanel
          selected={selected}
          actorId={actorId}
          people={people}
          disciplines={disciplines}
          isLead={isLead}
          canReviewProcurement={canReviewProcurement}
          isAcceptanceOwner={isAcceptanceOwner}
          run={run}
          onStartEdit={startEdit}
          onSubmitRequest={submitRequest}
          onReviewProcurement={actions.reviewOutsourcingProcurement}
          onStartOutsourcing={actions.startOutsourcing}
          onUpdateProgress={actions.updateOutsourcingProgress}
          onSubmitAcceptance={actions.submitOutsourcingAcceptance}
          onDecideAcceptance={actions.decideOutsourcingAcceptance}
          onAddSettlement={actions.addSettlementReference}
          onEvaluate={actions.evaluateOutsourcing}
        />
      </WorkspaceSplit>
    </AppPage>
  )
}
