import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  validateDispatchTask,
  type DispatchTask,
  type ProjectRecord,
  type WorkPackage,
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
  CheckCircle2,
  ExternalLink,
  FolderTree,
  Gauge,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useS01Workspace } from '../../bootstrap/workspace';
import { StatusPill } from '../../components/StatusPill';
import { ProjectWorkspaceLayout } from '../../layouts/ProjectWorkspaceLayout';
import { useS01UiStore } from '../../stores/ui-store';

export const DispatchView: React.FC = () => {
  const { projectId = 'proj-hydropower-01' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { repository, setWindowTitle, setWindowDirty, publishContext } = useS01Workspace();
  const setInspectorOpen = useS01UiStore((s) => s.setInspectorOpen);
  const scenario = useS01UiStore((s) => s.scenario);
  const setScenario = useS01UiStore((s) => s.setScenario);

  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [packages, setPackages] = useState<WorkPackage[]>([]);
  const [activePackageId, setActivePackageId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<DispatchTask[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setWindowDirty(false);
    void repository.getProject(projectId).then(async (found) => {
      const p = found ?? (await repository.listProjects())[0] ?? null;
      setProject(p);
    });
  }, [projectId, repository, setWindowDirty]);

  const activeStage =
    project?.stages.find((st) => st.id === searchParams.get('stage')) ??
    project?.stages[project.stages.length - 1] ??
    null;

  useEffect(() => {
    if (!project || !activeStage) return;
    setWindowTitle(`${project.name} · 任务分解与派工 (P11)`);
    void repository.listWorkPackages(project.id, activeStage.id).then((wps) => {
      setPackages(wps);
      setActivePackageId((prev) => prev ?? wps[0]?.id ?? null);
    });
  }, [project, activeStage, repository, setWindowTitle]);

  useEffect(() => {
    if (!activePackageId) return;
    void repository.listDispatchTasks(activePackageId).then((list) => {
      setTasks(list);
      setSelectedTaskId(list[0]?.id ?? null);
      setFeedback(null);
    });
  }, [activePackageId, repository]);

  const activePackage = useMemo(
    () => packages.find((w) => w.id === activePackageId) ?? packages[0] ?? null,
    [packages, activePackageId]
  );

  const orderedTree = useMemo(() => {
    const byParent = new Map<string | null, DispatchTask[]>();
    for (const t of tasks) {
      const list = byParent.get(t.parentId) ?? [];
      list.push(t);
      byParent.set(t.parentId, list);
    }
    const out: Array<{ task: DispatchTask; depth: number; hasChildren: boolean }> = [];
    const walk = (pid: string | null, depth: number) => {
      for (const item of byParent.get(pid) ?? []) {
        const kids = byParent.get(item.id) ?? [];
        out.push({ task: item, depth, hasChildren: kids.length > 0 });
        walk(item.id, depth + 1);
      }
    };
    walk(null, 1);
    return out;
  }, [tasks]);

  const selectedEntry = useMemo(
    () => orderedTree.find((e) => e.task.id === selectedTaskId) ?? orderedTree[0] ?? null,
    [orderedTree, selectedTaskId]
  );

  const validationIssues = useMemo(
    () =>
      selectedEntry
        ? validateDispatchTask(selectedEntry.task, selectedEntry.hasChildren)
        : [],
    [selectedEntry]
  );

  useEffect(() => {
    if (!project || !activeStage || !selectedEntry) return;
    publishContext({
      type: 's01.dispatch-task',
      id: selectedEntry.task.id,
      label: selectedEntry.task.title,
      attributes: {
        workPackage: activePackage?.code ?? '',
        status: selectedEntry.task.status,
        estimatedDays: selectedEntry.task.estimatedDays,
        revision: selectedEntry.task.arrangementRevision,
      },
    });
  }, [project, activeStage, activePackage, selectedEntry, publishContext]);

  const handleAdjustPrimaryDays = async (role: '设计主办' | '校核主办' | '审查主办', days: number) => {
    if (!selectedEntry || Number.isNaN(days) || days <= 0) return;
    const nextAssignments = selectedEntry.task.assignments.map((a) =>
      a.role === role ? { ...a, plannedDays: days } : a
    );
    const total = Number(nextAssignments.reduce((acc, a) => acc + a.plannedDays, 0).toFixed(2));
    // PRD TC017: Any edit to assignees/days bumps arrangementRevision and invalidates prior P12 approval!
    const updated: DispatchTask = {
      ...selectedEntry.task,
      assignments: nextAssignments,
      estimatedDays: total,
      arrangementRevision: selectedEntry.task.arrangementRevision + 1,
      status: selectedEntry.task.status === '核对可安排' ? '待重核' : selectedEntry.task.status,
    };
    const saved = await repository.updateDispatchTask(updated);
    setTasks((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
    setFeedback('已调整工日并递增安排版本：原负荷核对结论已按规则自动失效，须重新提交 P12 核对。');
  };

  const handleSubmitWorkloadCheck = async () => {
    if (!selectedEntry || selectedEntry.hasChildren) return;
    const updated: DispatchTask = {
      ...selectedEntry.task,
      status: '待负荷核对',
    };
    const saved = await repository.updateDispatchTask(updated);
    setTasks((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
    setFeedback('已提交至 P12 跨项目负荷核对队列（由生产管理/PMO 人工核对）。');
  };

  const handleFormalDispatch = async () => {
    if (!selectedEntry || validationIssues.length > 0) return;
    const updated: DispatchTask = {
      ...selectedEntry.task,
      status: '已派发',
    };
    const saved = await repository.updateDispatchTask(updated);
    setTasks((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
    setFeedback(`任务「${saved.title}」已正式派发，待设计/校核/审查三主办确认后进入设计中。`);
  };

  if (!project || !activeStage) {
    return <StatePanel state="loading" />;
  }

  const wpNavSection = (
    <NavigatorSection title="已发布专业工作包 (P09 锚定)">
      {packages.map((wp) => (
        <NavigatorItem
          key={wp.id}
          data-testid={`dispatch-wp-${wp.id}`}
          icon={<FolderTree className="h-3.5 w-3.5" />}
          label={wp.title}
          badge={wp.discipline}
          active={activePackage?.id === wp.id}
          onClick={() => setActivePackageId(wp.id)}
        />
      ))}
    </NavigatorSection>
  );

  const inspector = selectedEntry && scenario === 'normal' ? (
    <Inspector
      title={selectedEntry.task.title}
      subtitle={`安排版本 r${selectedEntry.task.arrangementRevision} · ${selectedEntry.hasChildren ? '父级汇总' : '可执行叶任务'}`}
      badge={<StatusPill label={selectedEntry.task.status} />}
      onClose={() => setInspectorOpen(false)}
    >
      <InspectorSection title="成果与计划窗">
        <InspectorField label="交付成果" value={selectedEntry.task.deliverable} />
        <InspectorField label="优先级" value={selectedEntry.task.priority} />
        <InspectorField
          label="计划起止"
          value={`${selectedEntry.task.plannedStart} ~ ${selectedEntry.task.plannedEnd}`}
          mono
        />
        <InspectorField label="截止时间" value={selectedEntry.task.deadline} mono />
        <InspectorField label="预计工日合计" value={`${selectedEntry.task.estimatedDays} 工日`} mono />
      </InspectorSection>

      {!selectedEntry.hasChildren && (
        <InspectorSection title="三主办任命与资格（互异强校验）">
          <div className="space-y-2">
            {selectedEntry.task.assignments.map((a) => (
              <div
                key={`${a.role}-${a.personId}`}
                className="rounded-xl border border-border bg-background p-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    {a.role} · {a.personName}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {a.qualificationRef ?? '缺少资格证号'}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>分配预计工日</span>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={a.plannedDays}
                    disabled={selectedEntry.task.status === '已派发'}
                    onChange={(e) => {
                      if (a.role === '设计主办' || a.role === '校核主办' || a.role === '审查主办') {
                        void handleAdjustPrimaryDays(a.role, Number(e.target.value));
                      }
                    }}
                    className="h-6 w-20 rounded border border-input bg-background px-1.5 text-right font-mono text-xs text-foreground disabled:opacity-60"
                  />
                </div>
              </div>
            ))}
          </div>
        </InspectorSection>
      )}

      <InspectorSection title="派工合规门禁（PR11 + P12）">
        {validationIssues.length === 0 ? (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11.5px] text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              三主办互异、校审资格有效、工日闭合且已通过最新版本（r
              {selectedEntry.task.arrangementRevision}）P12 负荷核对，允许正式派发。
            </span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {validationIssues.map((iss) => (
              <div
                key={iss.code}
                className="flex items-start gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-800 dark:text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{iss.message}</span>
              </div>
            ))}
          </div>
        )}
      </InspectorSection>
    </Inspector>
  ) : null;

  const actionBar =
    scenario === 'normal' && selectedEntry ? (
      <ActionBar
        status={
          feedback ? (
            <span className="inline-flex items-center gap-1 text-primary">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {feedback}
            </span>
          ) : (
            <span>
              工作包负责人：{activePackage?.leadName ?? '—'}（PR11 仅有效任命负责人可派工，设总不可代派）
            </span>
          )
        }
      >
        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate('/production/workload')}
        >
          <Gauge className="h-3.5 w-3.5" />
          前往 P12 负荷核对
        </Button>
        {!selectedEntry.hasChildren && selectedEntry.task.status !== '已派发' && (
          <Button
            size="sm"
            variant="outline"
            data-testid="dispatch-submit-workload"
            onClick={() => void handleSubmitWorkloadCheck()}
          >
            提交负荷核对
          </Button>
        )}
        <Button
          size="sm"
          disabled={validationIssues.length > 0 || selectedEntry.task.status === '已派发'}
          data-testid="dispatch-formal-send"
          onClick={() => void handleFormalDispatch()}
        >
          <Send className="h-3.5 w-3.5" />
          正式派发
        </Button>
      </ActionBar>
    ) : undefined;

  return (
    <ProjectWorkspaceLayout
      project={project}
      stage={activeStage}
      onStageChange={(stageId) => setSearchParams({ stage: stageId })}
      activeSection="dispatch"
      navigatorExtra={wpNavSection}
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
        <div className="flex h-full flex-col" data-testid="dispatch-canvas">
          {activePackage && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/25 px-4 py-2.5 text-xs">
              <div>
                <span className="font-mono text-muted-foreground">{activePackage.code}</span>
                <span className="mx-2 text-border">|</span>
                <span className="font-semibold text-foreground">{activePackage.title}</span>
                <span className="ml-2 text-muted-foreground">
                  负责人：{activePackage.leadName}
                </span>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                基线周期：{activePackage.plannedStart} ~ {activePackage.plannedEnd}
              </span>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-auto p-4">
            <div className="space-y-2">
              {orderedTree.map(({ task, depth, hasChildren }) => {
                const isSelected = selectedEntry?.task.id === task.id;
                const design = task.assignments.find((a) => a.role === '设计主办');
                const checker = task.assignments.find((a) => a.role === '校核主办');
                const reviewer = task.assignments.find((a) => a.role === '审查主办');

                return (
                  <div
                    key={task.id}
                    data-testid={`dispatch-task-${task.id}`}
                    style={{ marginLeft: `${(depth - 1) * 24}px` }}
                    onClick={() => setSelectedTaskId(task.id)}
                    className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                      isSelected
                        ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/25'
                        : 'border-border bg-card hover:border-foreground/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="text-[13px] font-semibold text-foreground">
                          {task.title}
                        </span>
                        {hasChildren ? (
                          <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            汇总父任务
                          </span>
                        ) : (
                          <StatusPill label={task.priority} />
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          {task.estimatedDays} 工日
                        </span>
                        <StatusPill label={task.status} />
                        {task.status === '已派发' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate('/studio/review/rev-spillway');
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                          >
                            去办理
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                      <span>成果：{task.deliverable}</span>
                      <span className="font-mono tabular-nums">
                        {task.plannedStart} ~ {task.plannedEnd}
                      </span>
                    </div>

                    {!hasChildren && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-border/60 pt-2 text-[11px]">
                        <span className="rounded-md bg-muted px-2 py-0.5 text-foreground">
                          设计：{design?.personName ?? '未定'} ({design?.plannedDays ?? 0}d)
                        </span>
                        <span className="rounded-md bg-muted px-2 py-0.5 text-foreground">
                          校核：{checker?.personName ?? '未定'} ({checker?.plannedDays ?? 0}d)
                        </span>
                        <span className="rounded-md bg-muted px-2 py-0.5 text-foreground">
                          审查：{reviewer?.personName ?? '未定'} ({reviewer?.plannedDays ?? 0}d)
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </ProjectWorkspaceLayout>
  );
};
