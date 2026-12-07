import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  buildWbsDisplayList,
  rollUpWbsParentDates,
  validateWbsTree,
  WBS_MAX_DEPTH,
  type PlanNode,
  type PlanVersion,
  type ProjectRecord,
} from '@swhi/production-domain';
import {
  ActionBar,
  Button,
  Inspector,
  InspectorField,
  InspectorSection,
  NavigatorItem,
  NavigatorSection,
  StatePanel,
} from '@swhi/system-ui';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  Columns2,
  Diamond,
  Plus,
  Table2,
} from 'lucide-react';
import { useS01Workspace } from '../../bootstrap/workspace';
import { StatusPill } from '../../components/StatusPill';
import { ProjectWorkspaceLayout } from '../../layouts/ProjectWorkspaceLayout';
import { useS01UiStore } from '../../stores/ui-store';

type PlanningDisplayMode = 'table' | 'split' | 'gantt';

function dayIndex(iso: string, minIso: string): number {
  const d1 = new Date(`${iso}T00:00:00Z`).getTime();
  const d0 = new Date(`${minIso}T00:00:00Z`).getTime();
  return Math.round((d1 - d0) / 86_400_000);
}

export const PlanningView: React.FC = () => {
  const { projectId = 'proj-hydropower-01' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { repository, setWindowTitle, setWindowDirty, publishContext } = useS01Workspace();
  const setInspectorOpen = useS01UiStore((s) => s.setInspectorOpen);
  const scenario = useS01UiStore((s) => s.scenario);
  const setScenario = useS01UiStore((s) => s.setScenario);

  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [plan, setPlan] = useState<PlanVersion | null>(null);
  const [nodes, setNodes] = useState<PlanNode[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [displayMode, setDisplayMode] = useState<PlanningDisplayMode>('table');
  const [dirty, setDirty] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    void repository.getProject(projectId).then(async (found) => {
      const p = found ?? (await repository.listProjects())[0] ?? null;
      setProject(p);
    });
  }, [projectId, repository]);

  const activeStage =
    project?.stages.find((st) => st.id === searchParams.get('stage')) ??
    project?.stages[project.stages.length - 1] ??
    null;

  useEffect(() => {
    if (!project || !activeStage) return;
    setWindowTitle(`${project.name} · 策划计划 (WBS)`);
    void repository.getPlanVersion(project.id, activeStage.id).then((loaded) => {
      setPlan(loaded);
      const rolled = loaded ? rollUpWbsParentDates(loaded.nodes) : [];
      setNodes(rolled);
      setSelectedNodeId(rolled[0]?.id ?? null);
      setDirty(false);
      setWindowDirty(false);
    });
  }, [project, activeStage, repository, setWindowTitle, setWindowDirty]);

  const displayList = useMemo(() => buildWbsDisplayList(nodes), [nodes]);
  const issues = useMemo(() => validateWbsTree(nodes), [nodes]);
  const selectedEntry = useMemo(
    () => displayList.find((d) => d.node.id === selectedNodeId) ?? displayList[0] ?? null,
    [displayList, selectedNodeId]
  );

  useEffect(() => {
    if (!project || !activeStage || !selectedEntry) return;
    publishContext({
      type: 's01.plan-node',
      id: selectedEntry.node.id,
      label: `${selectedEntry.wbsCode} ${selectedEntry.node.title}`,
      attributes: {
        wbsCode: selectedEntry.wbsCode,
        discipline: selectedEntry.node.discipline,
        owner: selectedEntry.node.ownerName,
        range: `${selectedEntry.node.startDate} ~ ${selectedEntry.node.endDate}`,
      },
    });
  }, [project, activeStage, selectedEntry, publishContext]);

  // Compute unified Gantt timeline span from the exact same `nodes` model
  const ganttBounds = useMemo(() => {
    if (nodes.length === 0) return { min: '2026-11-01', totalDays: 60 };
    let min = nodes[0]!.startDate;
    let max = nodes[0]!.endDate;
    for (const n of nodes) {
      if (n.startDate < min) min = n.startDate;
      if (n.baselineStartDate && n.baselineStartDate < min) min = n.baselineStartDate;
      if (n.endDate > max) max = n.endDate;
      if (n.baselineEndDate && n.baselineEndDate > max) max = n.baselineEndDate;
    }
    const span = Math.max(14, dayIndex(max, min) + 2);
    return { min, totalDays: span };
  }, [nodes]);

  const updateNode = (nodeId: string, patch: Partial<PlanNode>) => {
    setNodes((prev) =>
      rollUpWbsParentDates(prev.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)))
    );
    setDirty(true);
    setWindowDirty(true);
    setSaveNotice(null);
  };

  const handleAddChildNode = () => {
    if (!selectedEntry || !activeStage) return;
    if (selectedEntry.depth >= WBS_MAX_DEPTH || selectedEntry.node.isMilestone) return;
    const siblingCount = nodes.filter((n) => n.parentId === selectedEntry.node.id).length;
    const newNode: PlanNode = {
      id: `n-new-${Date.now().toString(36)}`,
      stageId: activeStage.id,
      parentId: selectedEntry.node.id,
      order: siblingCount,
      title: `新增子节点 ${selectedEntry.wbsCode}.${siblingCount + 1}`,
      discipline: selectedEntry.node.discipline,
      ownerId: selectedEntry.node.ownerId,
      ownerName: selectedEntry.node.ownerName,
      isMilestone: false,
      isWorkPackageRoot: false,
      startDate: selectedEntry.node.startDate,
      endDate: selectedEntry.node.endDate,
      baselineStartDate: null,
      baselineEndDate: null,
      deliverable: '待补充成果名称',
      dependencies: [],
    };
    setNodes((prev) => rollUpWbsParentDates([...prev, newNode]));
    setSelectedNodeId(newNode.id);
    setDirty(true);
    setWindowDirty(true);
    setSaveNotice(null);
  };

  const handleSaveDraft = async () => {
    if (!plan || issues.length > 0) return;
    const saved = await repository.savePlanNodes(plan.id, nodes);
    setPlan(saved);
    setNodes(saved.nodes);
    setDirty(false);
    setWindowDirty(false);
    setSaveNotice('已保存至当前评审会话草案（已自动汇总父节点起止日期）');
  };

  if (!project || !activeStage || !plan) {
    return <StatePanel state="loading" />;
  }

  const toolbarCenter = (
    <div
      role="group"
      aria-label="计划视图切换"
      className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5"
    >
      {(
        [
          { id: 'table', label: '表格 (默认)', Icon: Table2 },
          { id: 'split', label: '表格 + 甘特', Icon: Columns2 },
          { id: 'gantt', label: '甘特图', Icon: CalendarRange },
        ] as Array<{ id: PlanningDisplayMode; label: string; Icon: React.ComponentType<{ className?: string }> }>
      ).map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          data-testid={`planning-mode-${id}`}
          onClick={() => setDisplayMode(id)}
          className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs transition-colors ${
            displayMode === id
              ? 'bg-background font-medium text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );

  const wbsNavSection = (
    <NavigatorSection title="WBS 节点大纲 (1–3 级)">
      {displayList.map(({ node, wbsCode, depth }) => (
        <NavigatorItem
          key={node.id}
          indent={depth - 1}
          label={`${wbsCode} ${node.title}`}
          active={selectedEntry?.node.id === node.id}
          badge={node.isMilestone ? '◆' : undefined}
          onClick={() => setSelectedNodeId(node.id)}
        />
      ))}
    </NavigatorSection>
  );

  const inspector = selectedEntry && scenario === 'normal' ? (
    <Inspector
      title={selectedEntry.node.title}
      subtitle={`WBS ${selectedEntry.wbsCode} · 第 ${selectedEntry.depth}/${WBS_MAX_DEPTH} 级`}
      badge={
        selectedEntry.node.isMilestone ? (
          <StatusPill label="里程碑" />
        ) : (
          <StatusPill label={selectedEntry.node.discipline} />
        )
      }
      onClose={() => setInspectorOpen(false)}
    >
      <InspectorSection title="节点属性与日期（单源同步甘特图）">
        <InspectorField label="归口专业" value={selectedEntry.node.discipline} />
        <InspectorField label="负责人" value={selectedEntry.node.ownerName} />
        <InspectorField label="预期成果" value={selectedEntry.node.deliverable} />

        {selectedEntry.hasChildren ? (
          <div className="rounded-xl border border-border bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
            父节点日期由子节点自动汇总（{selectedEntry.node.startDate} ~ {selectedEntry.node.endDate}），不可手动覆盖。
          </div>
        ) : (
          <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-2.5">
            <label className="block space-y-1 text-[11px] text-muted-foreground">
              <span>拟定开始日期</span>
              <input
                type="date"
                data-testid="inspector-node-start"
                value={selectedEntry.node.startDate}
                onChange={(e) => {
                  const val = e.target.value;
                  updateNode(selectedEntry.node.id, {
                    startDate: val,
                    ...(selectedEntry.node.isMilestone ? { endDate: val } : {}),
                  });
                }}
                className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-xs text-foreground"
              />
            </label>
            <label className="block space-y-1 text-[11px] text-muted-foreground">
              <span>拟定结束日期</span>
              <input
                type="date"
                data-testid="inspector-node-end"
                value={selectedEntry.node.endDate}
                disabled={selectedEntry.node.isMilestone}
                onChange={(e) => updateNode(selectedEntry.node.id, { endDate: e.target.value })}
                className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-xs text-foreground disabled:opacity-60"
              />
            </label>
          </div>
        )}
      </InspectorSection>

      <InspectorSection title="批准基线对比">
        <InspectorField
          label="原基线起止"
          value={
            selectedEntry.node.baselineStartDate && selectedEntry.node.baselineEndDate
              ? `${selectedEntry.node.baselineStartDate} ~ ${selectedEntry.node.baselineEndDate}`
              : '新增节点（无旧基线）'
          }
          mono
        />
        <InspectorField
          label="前置依赖 (FS)"
          value={
            selectedEntry.node.dependencies.length > 0
              ? selectedEntry.node.dependencies
                  .map((d) => `提资日 ${d.handoffDate}`)
                  .join('、')
              : '无'
          }
          mono
        />
      </InspectorSection>

      <InspectorSection title="表 019 策划方案摘要">
        <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 p-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
          <div>
            <span className="font-medium text-foreground">总体方案：</span>
            {plan.designSchemeSummary}
          </div>
          <div>
            <span className="font-medium text-foreground">风险提示：</span>
            {plan.riskAssessment}
          </div>
          <div>
            <span className="font-medium text-foreground">线下交底签到表：</span>
            {plan.signInSheetStatus}
          </div>
        </div>
      </InspectorSection>
    </Inspector>
  ) : null;

  const actionBar =
    scenario === 'normal' ? (
      <ActionBar
        dirty={dirty}
        dirtyLabel="计划草案有未保存变更（已联动宿主关闭提醒）"
        status={
          issues.length > 0 ? (
            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-3.5 w-3.5" />
              {issues[0]!.message}（共 {issues.length} 项校验阻断）
            </span>
          ) : saveNotice ? (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saveNotice}
            </span>
          ) : (
            <span>
              单源 WBS 模型（表格与甘特同步）· 最大 {WBS_MAX_DEPTH} 级 · 基线更改须经 P10 审批发布
            </span>
          )
        }
      >
        <Button
          size="sm"
          variant="outline"
          disabled={!selectedEntry || selectedEntry.depth >= WBS_MAX_DEPTH || selectedEntry.node.isMilestone}
          data-testid="planning-add-child"
          onClick={handleAddChildNode}
        >
          <Plus className="h-3.5 w-3.5" />
          新增子节点
        </Button>
        <Button
          size="sm"
          disabled={!dirty || issues.length > 0}
          data-testid="planning-save-draft"
          onClick={() => void handleSaveDraft()}
        >
          保存变更草案
        </Button>
      </ActionBar>
    ) : undefined;

  const renderGanttBar = (node: PlanNode) => {
    const startPct = (dayIndex(node.startDate, ganttBounds.min) / ganttBounds.totalDays) * 100;
    const widthPct = Math.max(
      2,
      ((dayIndex(node.endDate, node.startDate) + 1) / ganttBounds.totalDays) * 100
    );
    const baseStartPct = node.baselineStartDate
      ? (dayIndex(node.baselineStartDate, ganttBounds.min) / ganttBounds.totalDays) * 100
      : null;
    const baseWidthPct =
      node.baselineStartDate && node.baselineEndDate
        ? Math.max(
            1.5,
            ((dayIndex(node.baselineEndDate, node.baselineStartDate) + 1) / ganttBounds.totalDays) * 100
          )
        : null;

    return (
      <div className="relative h-7 w-full min-w-[260px] rounded bg-muted/35">
        {baseStartPct !== null && baseWidthPct !== null && (
          <div
            title={`基线 ${node.baselineStartDate} ~ ${node.baselineEndDate}`}
            style={{ left: `${baseStartPct}%`, width: `${baseWidthPct}%` }}
            className="absolute bottom-1 h-1 rounded-full bg-foreground/25"
          />
        )}
        {node.isMilestone ? (
          <div
            title={`里程碑 ${node.startDate}`}
            style={{ left: `${startPct}%` }}
            className="absolute top-1.5 -translate-x-1/2 text-amber-500"
          >
            <Diamond className="h-3.5 w-3.5 fill-amber-500" />
          </div>
        ) : (
          <div
            title={`${node.title}: ${node.startDate} ~ ${node.endDate}`}
            style={{ left: `${startPct}%`, width: `${widthPct}%` }}
            className={`absolute top-1.5 h-3 rounded-full ${
              node.isWorkPackageRoot ? 'bg-primary' : 'bg-sky-500/85'
            }`}
          />
        )}
      </div>
    );
  };

  return (
    <ProjectWorkspaceLayout
      project={project}
      stage={activeStage}
      onStageChange={(stageId) => setSearchParams({ stage: stageId })}
      activeSection="planning"
      toolbarCenter={toolbarCenter}
      navigatorExtra={wbsNavSection}
      inspector={inspector}
      actionBar={actionBar}
    >
      {scenario !== 'normal' ? (
        <StatePanel
          state={scenario}
          actionLabel="恢复正常评审态"
          onAction={() => setScenario('normal')}
        />
      ) : (
        <div className="flex h-full flex-col" data-testid="planning-canvas">
          <div className="flex items-center justify-between border-b border-border bg-muted/25 px-4 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-foreground">{plan.versionLabel}</span>
              <StatusPill label={plan.status} />
            </div>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              共 {displayList.length} 个 WBS 节点 · 时间跨度 {ganttBounds.min} 起 {ganttBounds.totalDays} 天
            </span>
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="sticky top-0 z-10 border-b border-border bg-card text-[11px] font-medium text-muted-foreground">
                  <th className="w-20 py-2 pl-4 pr-2">WBS</th>
                  <th className="min-w-[220px] px-2 py-2">工作包 / 节点名称</th>
                  {displayMode !== 'gantt' && (
                    <>
                      <th className="whitespace-nowrap px-2 py-2">专业</th>
                      <th className="whitespace-nowrap px-2 py-2">负责人</th>
                      <th className="whitespace-nowrap px-2 py-2">开始日期</th>
                      <th className="whitespace-nowrap px-2 py-2">结束日期</th>
                      <th className="whitespace-nowrap px-2 py-2">基线状态</th>
                    </>
                  )}
                  {displayMode !== 'table' && (
                    <th className="min-w-[300px] py-2 pl-2 pr-4">
                      同步甘特时间轴（浅灰细条 = 批准基线，蓝条 = 当前草案）
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {displayList.map(({ node, wbsCode, depth, hasChildren }) => {
                  const isSelected = selectedEntry?.node.id === node.id;
                  const shifted =
                    (node.baselineStartDate && node.baselineStartDate !== node.startDate) ||
                    (node.baselineEndDate && node.baselineEndDate !== node.endDate);
                  return (
                    <tr
                      key={node.id}
                      data-testid={`wbs-row-${node.id}`}
                      onClick={() => setSelectedNodeId(node.id)}
                      className={`cursor-pointer border-b border-border/60 transition-colors ${
                        isSelected ? 'bg-primary/10' : 'hover:bg-muted/35'
                      }`}
                    >
                      <td className="py-2 pl-4 pr-2 font-mono text-[11.5px] tabular-nums text-muted-foreground">
                        {wbsCode}
                      </td>
                      <td className="px-2 py-2">
                        <div
                          className="flex items-center gap-1.5"
                          style={{ paddingLeft: `${(depth - 1) * 16}px` }}
                        >
                          {node.isMilestone && (
                            <Diamond className="h-3 w-3 shrink-0 fill-amber-500 text-amber-500" />
                          )}
                          <span
                            className={
                              hasChildren || node.isWorkPackageRoot
                                ? 'font-semibold text-foreground'
                                : 'text-foreground/90'
                            }
                          >
                            {node.title}
                          </span>
                          {node.isWorkPackageRoot && (
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                              工作包根
                            </span>
                          )}
                        </div>
                      </td>
                      {displayMode !== 'gantt' && (
                        <>
                          <td className="whitespace-nowrap px-2 py-2 text-muted-foreground">{node.discipline}</td>
                          <td className="whitespace-nowrap px-2 py-2 text-foreground/90">{node.ownerName}</td>
                          <td className="whitespace-nowrap px-2 py-2 font-mono tabular-nums text-foreground/90">
                            {node.startDate}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 font-mono tabular-nums text-foreground/90">
                            {node.endDate}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2">
                            {shifted ? (
                              <StatusPill label="需关注" />
                            ) : (
                              <span className="text-[11px] text-muted-foreground">与基线一致</span>
                            )}
                          </td>
                        </>
                      )}
                      {displayMode !== 'table' && (
                        <td className="py-1.5 pl-2 pr-4">{renderGanttBar(node)}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </ProjectWorkspaceLayout>
  );
};
