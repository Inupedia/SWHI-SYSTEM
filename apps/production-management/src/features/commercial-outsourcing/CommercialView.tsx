import { Link } from 'react-router-dom'
import { ArrowDownToLine } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  ScrollableTabsContent,
  Tabs,
  TabsList,
  TabsTrigger,
  ToneBadge,
} from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { CommercialAllocationTab } from './CommercialAllocationTab'
import { CommercialBasisTab } from './CommercialBasisTab'
import { CommercialCostTab } from './CommercialCostTab'
import { CommercialImprovementTab } from './CommercialImprovementTab'
import { CommercialPortfolioTab } from './CommercialPortfolioTab'
import { money, type CommercialWorkspace } from './shared'
import { useCommercialWorkspaceState } from './useCommercialWorkspaceState'

const COMMERCIAL_TABS: readonly [CommercialWorkspace, string][] = [
  ['basis', '生产依据'],
  ['allocation', '产值分配'],
  ['cost', '成本归属'],
  ['improvement', '偏差改进'],
  ['portfolio', '授权项目汇总'],
]

export function Commercial() {
  const state = useCommercialWorkspaceState()
  const {
    projectId,
    stageId,
    production,
    operations,
    project,
    stage,
    actorId,
    people,
    appointments,
    disciplines,
    workspace,
    switchWorkspace,
    workspaceRef,
    actions,
    bases,
    results,
    resultHistory,
    linkedHistoricalResult,
    allocations,
    costs,
    improvementActions,
    isFinance,
    isCommercial,
    isProjectLead,
    basisDisciplineOptions,
    confirmedRevenue,
    approvedHours,
    confirmedCostPeriods,
    officialCost,
    comparablePeriods,
    officialProfit,
    crossProjectRows,
    allocationResultId,
    setAllocationResultId,
    allocationRows,
    setAllocationRows,
    allocationId,
    setAllocationId,
    allocationNote,
    setAllocationNote,
    runAction,
    exportReport,
  } = state

  if (!production || !operations || !project || !stage) {
    return (
      <AppPage layout="viewport">
        <Empty
          title="项目或阶段不可用"
          detail="请从有权项目的阶段空间重新进入产值成本分析。"
          action={
            <Button asChild>
              <Link to="/projects">返回全部项目</Link>
            </Button>
          }
        />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="产值成本与分析"
        description={
          comparablePeriods.length
            ? `可比周期含产值与成本均确认的 ${[...comparablePeriods].sort().join('、')} 周期。`
            : '尚无成本已确认的匹配周期，暂不计算可比周期正式结余。'
        }
        meta={
          <>
            <ToneBadge tone="brand">已确认产值 {money(confirmedRevenue)}</ToneBadge>
            <ToneBadge tone="info">已审批工时 {approvedHours.toFixed(1)} h</ToneBadge>
            <ToneBadge tone="warning">
              正式成本 {confirmedCostPeriods.size ? money(officialCost) : '未形成'}
            </ToneBadge>
            <ToneBadge tone={comparablePeriods.length ? (officialProfit >= 0 ? 'success' : 'danger') : 'neutral'}>
              可比结余 {comparablePeriods.length ? money(officialProfit) : '—'}
            </ToneBadge>
          </>
        }
        actions={
          <Button type="button" variant="outline" onClick={exportReport}>
            <ArrowDownToLine size={14} />
            导出当前分析
          </Button>
        }
      />

      <Tabs
        value={workspace}
        onValueChange={(value) => switchWorkspace(value as CommercialWorkspace)}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <PageToolbar
          variant="standalone"
          start={
            <TabsList aria-label="经营工作区">
              {COMMERCIAL_TABS.map(([value, label]) => (
                <TabsTrigger key={value} value={value} className="px-3">
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          }
        />

        <div
          ref={workspaceRef}
          role="region"
          tabIndex={0}
          aria-label="经营工作区内容"
          className="flex min-h-0 min-w-0 flex-1 flex-col focus-visible:outline-none"
        >
          <ScrollableTabsContent
            value="basis"
            aria-label="生产依据"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialBasisTab
              projectId={projectId}
              stageId={stageId}
              actorId={actorId}
              people={people}
              disciplines={disciplines}
              tasks={production.tasks}
              basisDisciplineOptions={basisDisciplineOptions}
              bases={bases}
              results={results}
              resultHistory={resultHistory}
              linkedHistoricalResult={linkedHistoricalResult}
              isCommercial={isCommercial}
              isFinance={isFinance}
              runAction={runAction}
              onSaveBasis={actions.saveBasis}
              onSubmitBasis={actions.submitBasis}
              onReviewBasis={actions.reviewBasis}
              onConfirmRevenue={actions.confirmRevenue}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="allocation"
            aria-label="产值分配"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialAllocationTab
              actorId={actorId}
              people={people}
              disciplines={disciplines}
              appointments={appointments}
              results={results}
              allocations={allocations}
              isProjectLead={isProjectLead}
              isCommercial={isCommercial}
              allocationResultId={allocationResultId}
              setAllocationResultId={setAllocationResultId}
              allocationId={allocationId}
              setAllocationId={setAllocationId}
              allocationRows={allocationRows}
              setAllocationRows={setAllocationRows}
              allocationNote={allocationNote}
              setAllocationNote={setAllocationNote}
              runAction={runAction}
              onSaveAllocation={actions.saveAllocation}
              onSubmitAllocation={actions.submitAllocation}
              onReviewAllocation={actions.reviewAllocation}
              onConfirmAllocation={actions.confirmAllocation}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="cost"
            aria-label="成本归属"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialCostTab
              projectId={projectId}
              stageId={stageId}
              actorId={actorId}
              costs={costs}
              isFinance={isFinance}
              isProjectLead={isProjectLead}
              runAction={runAction}
              onCreateCostReview={actions.createCostReview}
              onReviseCostReview={actions.reviseCostReview}
              onReviewCostOwnership={actions.reviewCostOwnership}
              onConfirmCost={actions.confirmCost}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="improvement"
            aria-label="偏差改进"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialImprovementTab
              projectId={projectId}
              stageId={stageId}
              actorId={actorId}
              people={people}
              improvementActions={improvementActions}
              isProjectLead={isProjectLead}
              runAction={runAction}
              onAddImprovementAction={actions.addImprovementAction}
              onUpdateImprovementAction={actions.updateImprovementAction}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="portfolio"
            aria-label="授权项目汇总"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialPortfolioTab rows={crossProjectRows} />
          </ScrollableTabsContent>
        </div>
      </Tabs>
    </AppPage>
  )
}
