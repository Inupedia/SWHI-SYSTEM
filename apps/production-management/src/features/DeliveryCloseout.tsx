import { useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowDownToLine, Plus } from '@swhi/system-ui/icons'
import { useShallow } from 'zustand/react/shallow'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  Panel,
  ScrollableTabsContent,
  SearchInput,
  Tabs,
  TabsList,
  TabsTrigger,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { EnterpriseSessionGate } from '@/adapters/EnterpriseSessionGate'
import { usePmDataMode } from '@/adapters/data-mode'
import { DomainGate } from '@/app/DataGate'
import type { DomainStoreKey } from '@/app/domain-stores'
import { exportCsvFile } from '@/app/utils'
import { canAccessProjectStage } from '@/services/production'
import { useProduction } from '@/stores/production'
import { useCloseoutAdmin } from '@/stores/closeout-admin'
import type { CloseoutCheck } from '@/types/domain'
import { ArchiveTransferPanel } from './delivery/ArchiveTransferPanel'
import { ClosingReadinessPanel } from './delivery/ClosingReadinessPanel'
import { DeliverableWorkPackagesPanel } from './delivery/DeliverableWorkPackagesPanel'
import { DeliveryBatchesWorkspace } from './delivery/DeliveryBatchesWorkspace'
import { DeliveryComposerDialog, type ProductRuleDraft } from './delivery/DeliveryComposerDialog'
import { EnterpriseCloseoutWorkspace } from './delivery/EnterpriseCloseoutWorkspace'
import { CustomerVisitsPanel, PostEvaluationPanel } from './delivery/VisitsAndEvaluationPanels'

const CLOSEOUT_ADMIN_ONLY: readonly DomainStoreKey[] = ['closeoutAdmin']

const closeoutTabs = [
  ['delivery', '成果交付'],
  ['archive', '档案移交'],
  ['closing', '收尾与关闭'],
  ['visits', '回访'],
  ['evaluation', '后评价'],
] as const
const validCloseoutTabIds = new Set<string>(closeoutTabs.map(([id]) => id))

export function DeliveryCloseout() {
  const { mode } = usePmDataMode()
  if (mode === 'enterprise') {
    return (
      <EnterpriseSessionGate>
        <EnterpriseCloseoutWorkspace />
      </EnterpriseSessionGate>
    )
  }
  return (
    <DomainGate domains={CLOSEOUT_ADMIN_ONLY}>
      <PreviewDeliveryCloseoutWorkspace />
    </DomainGate>
  )
}

function PreviewDeliveryCloseoutWorkspace() {
  const { projectId = '', stageId = '' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const data = useCloseoutAdmin((state) => state.data)
  const actions = useCloseoutAdmin(
    useShallow((state) => ({
      createDeliveryDraft: state.createDeliveryDraft,
      setDeliveryRecipient: state.setDeliveryRecipient,
      recordProductQuality: state.recordProductQuality,
      addSignatureEvidence: state.addSignatureEvidence,
      submitDelivery: state.submitDelivery,
      processDeliveryReceipt: state.processDeliveryReceipt,
      createDeliveryResubmission: state.createDeliveryResubmission,
      createArchiveTransfer: state.createArchiveTransfer,
      processArchive: state.processArchive,
      getCloseoutReadiness: state.getCloseoutReadiness,
      requestClose: state.requestClose,
      decideClose: state.decideClose,
      requestReopen: state.requestReopen,
      decideReopen: state.decideReopen,
      updateFollowup: state.updateFollowup,
      createVisit: state.createVisit,
      registerVisitFeedback: state.registerVisitFeedback,
      respondVisit: state.respondVisit,
      confirmVisit: state.confirmVisit,
      saveEvaluation: state.saveEvaluation,
      submitEvaluation: state.submitEvaluation,
      reviewEvaluation: state.reviewEvaluation,
    })),
  )

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const people = production?.people ?? []
  const disciplines = production?.disciplines ?? []
  const rawTab = params.get('tab')
  const tab = rawTab && validCloseoutTabIds.has(rawTab) ? rawTab : 'delivery'
  const focusedCloseoutId = params.get('record')
  const focusedArchiveId = params.get('archive')
  const focusedVisitId = params.get('visit')
  const focusedEvaluationId = params.get('evaluation')

  const setTab = (value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('tab', value)
        return next
      },
      { replace: true },
    )
  const search = params.get('q') ?? ''
  const setSearch = (value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set('q', value)
        else next.delete('q')
        return next
      },
      { replace: true },
    )

  const [composerOpen, setComposerOpen] = useState(() => Boolean(params.get('task')))
  const [taskIds, setTaskIds] = useState<string[]>(() => {
    const linkedTaskId = params.get('task')
    return linkedTaskId ? [linkedTaskId] : []
  })
  const [rules, setRules] = useState<Record<string, ProductRuleDraft>>({})
  const [scope, setScope] = useState<'阶段' | '工程'>('阶段')

  const batches = (data?.batches ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const visibleBatches = batches.filter((item) =>
    matchesWorkspaceSearch(
      search,
      String(item.batchNo),
      item.recipientUnit,
      ...item.items.map((product) => product.productName),
    ),
  )
  const archives = (data?.archives ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const selectedBatch = batches.find((item) => item.id === params.get('batch')) ?? batches[0]
  const tasks = production?.tasks.filter((item) => item.projectId === projectId && item.stageId === stageId) ?? []
  const completedTasks = tasks.filter((item) => item.state === '已完成')
  const closeouts = (data?.closeouts ?? []).filter((item) => item.projectId === projectId)
  const visits = (data?.visits ?? []).filter((item) => item.projectId === projectId)
  const evaluations = (data?.evaluations ?? []).filter((item) => item.projectId === projectId)
  const activeConfig = [...(data?.releases ?? [])]
    .filter((item) => item.status === '已发布')
    .sort((a, b) => b.version - a.version)[0]
  const isLead = project?.leadId === actorId
  const isQualityReviewer =
    activeConfig?.approvalRoutes.find((item) => item.process === '产品质量核对')?.approverIds.includes(actorId) ??
    false

  let readiness: CloseoutCheck[] = []
  if (project) {
    try {
      readiness = actions.getCloseoutReadiness(project.id, scope, scope === '阶段' ? stageId : undefined)
    } catch {
      readiness = []
    }
  }

  const run = (command: () => unknown, message: string): boolean => {
    try {
      command()
      notify.success(message)
      return true
    } catch (cause) {
      notify.error(messageOf(cause, '操作失败，请检查后重试。'))
      return false
    }
  }

  const finishAssignedWork = (command: () => unknown, message: string) => {
    run(() => {
      command()
      if (!canAccessProjectStage(projectId, stageId, actorId)) {
        navigate('/workbench#workbench-queue', { replace: true })
      }
    }, message)
  }

  const createDelivery = (event: FormEvent) => {
    event.preventDefault()
    if (!project || !stage) return
    run(() => {
      const created = actions.createDeliveryDraft(actorId, project.id, stage.id, taskIds, {
        productLevelByTask: Object.fromEntries(taskIds.map((id) => [id, rules[id]?.level ?? 'C'])),
        productCodeByTask: Object.fromEntries(taskIds.map((id) => [id, rules[id]?.code ?? ''])),
        signatureRequirementsByTask: Object.fromEntries(taskIds.map((id) => [id, rules[id]?.roles ?? []])),
      })
      setParams({ tab: 'delivery', batch: created.id })
      setTaskIds([])
      setComposerOpen(false)
    }, '交付草稿已建立；当前成果版本已经锁定。')
  }

  const exportDelivery = () => {
    exportCsvFile(
      '交付归档清单.csv',
      ['批次', '状态', '产品', '成果版本', '质量结论', '签署要求', '接收单位', '回执日期', '档号'],
      batches.flatMap((batch) =>
        batch.items.map((item) => [
          String(batch.batchNo),
          batch.status,
          item.productName,
          production?.taskSubmissions.find((sub) => sub.id === item.submissionId)?.versionNo ?? '',
          item.qualityResult,
          item.signatureRequirements.join('、'),
          batch.recipientUnit,
          batch.receiptDate ?? '',
          archives.find((archive) => archive.deliveryBatchId === batch.id)?.archiveNo ?? '',
        ]),
      ),
    )
    notify.info('已导出交付归档清单 CSV。')
  }

  if (!production || !data || !project || !stage) {
    return (
      <AppPage layout="viewport">
        <Panel className="p-4">
          <Empty title="项目阶段不可用" detail="请从有权项目的阶段空间重新打开成果交付与收尾工作区。" />
        </Panel>
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="成果交付与项目收尾"
        meta={
          <>
            <ToneBadge tone="brand">交付 {batches.length} 批</ToneBadge>
            <ToneBadge tone="neutral">已归档 {archives.filter((a) => a.status === '已归档').length} 项</ToneBadge>
          </>
        }
        actions={
          <>
            {isLead && completedTasks.length > 0 ? (
              <Button type="button" onClick={() => setComposerOpen(true)}>
                <Plus size={14} aria-hidden="true" />
                编制交付清单
              </Button>
            ) : null}
            <Button variant="outline" type="button" onClick={exportDelivery}>
              <ArrowDownToLine size={14} aria-hidden="true" />
              导出清单
            </Button>
          </>
        }
      />

      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-3">
        <PageToolbar
          variant="standalone"
          start={
            <TabsList aria-label="交付和收尾模块">
              {closeoutTabs.map(([id, label]) => (
                <TabsTrigger key={id} value={id} className="px-3">
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          }
          search={
            tab === 'delivery' ? (
              <SearchInput
                id="delivery-batch-search"
                aria-label="搜索交付批次"
                placeholder="批次、产品或接收单位"
                value={search}
                onValueChange={setSearch}
              />
            ) : undefined
          }
        />

        <ScrollableTabsContent
          value="delivery"
          aria-label="成果交付"
          tabIndex={0}
          className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          contentClassName="space-y-4 pb-4"
        >
          {isLead && completedTasks.length > 0 ? (
            <DeliveryComposerDialog
              open={composerOpen}
              onOpenChange={setComposerOpen}
              completedTasks={completedTasks}
              assignments={production.assignments}
              taskIds={taskIds}
              setTaskIds={setTaskIds}
              rules={rules}
              setRules={setRules}
              onSubmit={createDelivery}
            />
          ) : null}

          <DeliverableWorkPackagesPanel
            projectId={projectId}
            stageId={stageId}
            actorId={actorId}
            disciplines={production.disciplines}
            people={people}
            onMutated={() => void useCloseoutAdmin.getState().load(actorId)}
          />

          <DeliveryBatchesWorkspace
            search={search}
            batches={batches}
            visibleBatches={visibleBatches}
            selectedBatch={selectedBatch}
            onSelectBatch={(batchId) =>
              setParams(
                (current) => {
                  const next = new URLSearchParams(current)
                  next.set('tab', tab)
                  next.set('batch', batchId)
                  return next
                },
                { replace: true },
              )
            }
            archives={archives}
            assignments={production.assignments}
            taskSubmissions={production.taskSubmissions}
            people={people}
            actorId={actorId}
            isLead={isLead}
            isQualityReviewer={isQualityReviewer}
            onAddSignatureEvidence={(batchId, itemId, role, filename) =>
              void run(() => actions.addSignatureEvidence(batchId, itemId, actorId, role, filename), `${role}签署证据引用已留存。`)
            }
            onRecordQuality={(batchId, itemId, result, evidence, note) =>
              void run(
                () => actions.recordProductQuality(batchId, itemId, actorId, result, evidence, note),
                '产品质量核对结果及凭据已记录。',
              )
            }
            onSetRecipient={(batchId, recipient) =>
              run(() => actions.setDeliveryRecipient(batchId, actorId, recipient), '接收对象已保存。')
            }
            onSubmitDelivery={(batchId, recipient) =>
              run(
                () => actions.submitDelivery(batchId, actorId, recipient),
                '正式交接已提交指定接收人；归档状态仍独立。',
              )
            }
            onProcessReceipt={(batchId, action, receipt) =>
              finishAssignedWork(
                () => actions.processDeliveryReceipt(batchId, actorId, action, receipt),
                action === '接收' ? '实际接收凭据已登记。' : '交付批次已退回补充；原批次和意见保留。',
              )
            }
            onCreateArchiveTransfer={(batchId, receiverId) =>
              void run(
                () => actions.createArchiveTransfer(batchId, actorId, receiverId),
                '已建立独立归档移交，等待档案接收岗登记正式档号。',
              )
            }
            onResubmitBatch={(batchId) =>
              void run(() => {
                const next = actions.createDeliveryResubmission(batchId, actorId)
                setParams({ tab: 'delivery', batch: next.id })
              }, '已建立新补充批次；原批次及回执保留。')
            }
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent value="archive" aria-label="档案移交" tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <ArchiveTransferPanel
            archives={archives}
            batches={batches}
            people={people}
            actorId={actorId}
            focusedArchiveId={focusedArchiveId}
            onProcessArchive={(archiveId, action, input) =>
              finishAssignedWork(
                () => actions.processArchive(archiveId, actorId, action, input),
                action === '接收' ? '档案岗已确认正式档号及接收凭据。' : '档案记录已退回补充。',
              )
            }
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent value="closing" aria-label="收尾与关闭" tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <ClosingReadinessPanel
            projectId={projectId}
            stageId={stageId}
            stage={stage}
            stages={production.stages}
            scope={scope}
            setScope={setScope}
            readiness={readiness}
            closeouts={closeouts}
            people={people}
            actorId={actorId}
            isLead={isLead}
            focusedCloseoutId={focusedCloseoutId}
            onRequestClose={(input) =>
              run(() => actions.requestClose(actorId, input), '关闭申请已提交配置审批人；当前业务尚未冻结。')
            }
            onDecideClose={(recordId, decision, note) =>
              run(
                () => actions.decideClose(recordId, actorId, decision, note),
                decision === '同意' ? '审批通过；指定范围已冻结。' : '关闭申请已退回补充。',
              )
            }
            onRequestReopen={(recordId, reason, scopeValue) =>
              run(() => actions.requestReopen(recordId, actorId, reason, scopeValue), '重开申请已提交配置审批人。')
            }
            onDecideReopen={(recordId, decision, note) =>
              void run(
                () => actions.decideReopen(recordId, actorId, decision, note),
                decision === '同意' ? '重开申请获批；指定范围已恢复办理。' : '重开申请已驳回；范围继续保持关闭。',
              )
            }
            onUpdateFollowup={(recordId, checkId, status, evidence) =>
              void run(
                () => actions.updateFollowup(recordId, checkId, actorId, { status, evidence }),
                '非阻断遗留跟踪状态已更新。',
              )
            }
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent value="visits" aria-label="回访" tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <CustomerVisitsPanel
            projectId={projectId}
            visits={visits}
            disciplines={disciplines}
            teamAppointments={production.teamAppointments}
            people={people}
            actorId={actorId}
            isLead={isLead}
            focusedVisitId={focusedVisitId}
            onCreateVisit={(input) => run(() => actions.createVisit(actorId, input), '回访计划已保存。')}
            onRegisterFeedback={(visitId, input) =>
              void run(() => actions.registerVisitFeedback(visitId, actorId, input), '顾客意见已分派到责任专业。')
            }
            onRespondVisit={(visitId, response) =>
              void run(() => actions.respondVisit(visitId, actorId, response), '处理方案已提交设总确认。')
            }
            onConfirmVisit={(visitId, decision, confirmation) =>
              void run(
                () => actions.confirmVisit(visitId, actorId, decision, confirmation),
                decision === '已销项' ? '回访意见已确认销项。' : '顾客意见已退回责任专业继续处理。',
              )
            }
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent value="evaluation" aria-label="后评价" tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <PostEvaluationPanel
            projectId={projectId}
            evaluations={evaluations}
            activeConfig={activeConfig}
            people={people}
            actorId={actorId}
            isLead={isLead}
            focusedEvaluationId={focusedEvaluationId}
            onSubmitEvaluation={(input) =>
              run(() => {
                const report = actions.saveEvaluation(actorId, input)
                actions.submitEvaluation(report.id, actorId)
              }, '后评价报告已提交配置审议人。')
            }
            onReviewEvaluation={(reportId, decision, note) =>
              void run(
                () => actions.reviewEvaluation(reportId, actorId, decision, note),
                decision === '通过' ? '后评价审议完成。' : '后评价报告已退回修订。',
              )
            }
          />
        </ScrollableTabsContent>
      </Tabs>
    </AppPage>
  )
}
