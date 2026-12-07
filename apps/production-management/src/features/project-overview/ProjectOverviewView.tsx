import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { computeTaskCompletionRate, type ProjectRecord } from '@swhi/production-domain';
import {
  Button,
  Inspector,
  InspectorField,
  InspectorSection,
  StatePanel,
} from '@swhi/system-ui';
import {
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  CheckSquare,
  Clock,
  GitBranch,
  Lock,
} from 'lucide-react';
import { useS01Workspace } from '../../bootstrap/workspace';
import { StatusPill } from '../../components/StatusPill';
import { ProjectWorkspaceLayout } from '../../layouts/ProjectWorkspaceLayout';
import { useS01UiStore } from '../../stores/ui-store';

export const ProjectOverviewView: React.FC = () => {
  const { projectId = 'proj-hydropower-01' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { repository, setWindowTitle, setWindowDirty, publishContext } = useS01Workspace();
  const setInspectorOpen = useS01UiStore((s) => s.setInspectorOpen);
  const scenario = useS01UiStore((s) => s.scenario);
  const setScenario = useS01UiStore((s) => s.setScenario);

  const [project, setProject] = useState<ProjectRecord | null>(null);

  useEffect(() => {
    setWindowDirty(false);
    void repository.getProject(projectId).then(async (found) => {
      if (found) {
        setProject(found);
      } else {
        const list = await repository.listProjects();
        setProject(list[0] ?? null);
      }
    });
  }, [projectId, repository, setWindowDirty]);

  const activeStage =
    project?.stages.find((st) => st.id === searchParams.get('stage')) ??
    project?.stages[project.stages.length - 1] ??
    null;

  useEffect(() => {
    if (!project || !activeStage) return;
    setWindowTitle(`${project.name} · 项目概览 (${activeStage.stageType})`);
    publishContext({
      type: 's01.stage-overview',
      id: activeStage.id,
      label: `${project.name} · ${activeStage.stageName}`,
      attributes: {
        projectCode: project.projectCode,
        stage: activeStage.stageName,
        planVersion: activeStage.publishedPlanVersion ?? '草稿',
        status: activeStage.status,
      },
    });
  }, [project, activeStage, setWindowTitle, publishContext]);

  if (!project || !activeStage) {
    return <StatePanel state="loading" />;
  }

  const completion = computeTaskCompletionRate(project);

  const inspector = (
    <Inspector
      title="项目与阶段属性"
      subtitle={project.projectCode}
      badge={<StatusPill label={project.health} />}
      onClose={() => setInspectorOpen(false)}
    >
      <InspectorSection title="合同与商务来源（只读）">
        <InspectorField label="业主单位" value={project.customerName} />
        <InspectorField label="合同引用" value={project.contractRef} />
        <InspectorField label="来源系统" value={project.sourceSystem} />
      </InspectorSection>

      <InspectorSection title="阶段计划基线">
        <InspectorField label="当前阶段" value={activeStage.stageName} />
        <InspectorField
          label="批准版本"
          value={activeStage.publishedPlanVersion ?? '尚未发布基线'}
          mono
        />
        <InspectorField
          label="计划起止"
          value={`${activeStage.plannedStart} ~ ${activeStage.plannedEnd}`}
          mono
        />
        <div className="flex items-center gap-1.5 rounded-xl border border-border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>已发布基线日期在概览页只读，调整须走 P10 正式计划变更审批。</span>
        </div>
      </InspectorSection>

      <InspectorSection title="参建专业配置">
        <div className="flex flex-wrap gap-1.5">
          {activeStage.disciplines.map((d) => (
            <span
              key={d}
              className="rounded-lg border border-border bg-background px-2 py-0.5 text-[11px] text-foreground"
            >
              {d}
            </span>
          ))}
        </div>
      </InspectorSection>
    </Inspector>
  );

  return (
    <ProjectWorkspaceLayout
      project={project}
      stage={activeStage}
      onStageChange={(stageId) => setSearchParams({ stage: stageId })}
      activeSection="overview"
      inspector={inspector}
    >
      {scenario !== 'normal' ? (
        <StatePanel
          state={scenario}
          actionLabel="恢复正常评审态"
          onAction={() => setScenario('normal')}
        />
      ) : (
        <div className="mx-auto max-w-5xl space-y-5 p-5" data-testid="project-overview-canvas">
          {/* Header Banner */}
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-border bg-card p-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-mono">{project.projectCode}</span>
                <span>·</span>
                <span>{project.projectType}</span>
                <span>·</span>
                <span>
                  {project.region} / {project.basin}
                </span>
              </div>
              <h1 className="text-lg font-semibold tracking-tight text-foreground">
                {project.name} — {activeStage.stageName}
              </h1>
              <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                {project.engineeringTraits}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate(`/projects/${project.id}/planning?stage=${activeStage.id}`)}
              >
                <CalendarRange className="h-3.5 w-3.5" />
                进入策划计划
              </Button>
              <Button
                size="sm"
                onClick={() => navigate(`/projects/${project.id}/dispatch?stage=${activeStage.id}`)}
              >
                <GitBranch className="h-3.5 w-3.5" />
                任务分解与派工
              </Button>
            </div>
          </div>

          {/* 4 Metric Cards — Strictly Separating Task Completion Rate vs Physical Progress vs Approved Hours */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="text-[11px] font-medium text-muted-foreground">
                叶任务完成率（非形象进度）
              </div>
              <div className="mt-1.5 text-xl font-semibold tabular-nums text-foreground">
                {completion.ratio !== null ? `${completion.ratio}%` : '无任务'}
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                已完成 {project.completedLeafTaskCount} / 有效叶任务 {project.activeLeafTaskCount}
                （不含终止 {project.terminatedLeafTaskCount}）
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="text-[11px] font-medium text-muted-foreground">
                阶段填报形象进度（需依据）
              </div>
              <div className="mt-1.5 text-xl font-semibold tabular-nums text-foreground">
                {activeStage.reportedPhysicalProgress !== null
                  ? `${activeStage.reportedPhysicalProgress}%`
                  : '未填报'}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                独立于任务完成率，未完成节点上限 99%
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="text-[11px] font-medium text-muted-foreground">
                已审批实际工时汇总（D11）
              </div>
              <div className="mt-1.5 text-xl font-semibold tabular-nums text-foreground">
                {activeStage.approvedHours.toLocaleString()} h
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                实际小时与预计工日严格独立保存
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="text-[11px] font-medium text-muted-foreground">批准计划基线版本</div>
              <div className="mt-1.5 text-xl font-semibold tabular-nums text-foreground">
                {activeStage.publishedPlanVersion ?? '草稿编制中'}
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {activeStage.plannedStart} ~ {activeStage.plannedEnd}
              </div>
            </div>
          </div>

          {/* Two-column lower section: Milestones + Direct Workspace Jump Cards */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            <div className="rounded-2xl border border-border bg-card p-4 lg:col-span-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  已发布关键节点里程碑（只读引用 P09 基线）
                </h2>
                <span className="text-[11px] text-muted-foreground">
                  共 {activeStage.milestones.length} 项
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {activeStage.milestones.map((ms) => (
                  <div
                    key={ms.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/25 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {ms.status === '已完成' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                      ) : (
                        <Clock className="h-4 w-4 shrink-0 text-primary" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-foreground">{ms.title}</div>
                        <div className="text-[11px] text-muted-foreground">
                          归口专业：{ms.discipline} · 基线 {ms.baselineVersion}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {ms.targetDate}
                      </span>
                      <StatusPill label={ms.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3 lg:col-span-2">
              <div className="rounded-2xl border border-border bg-card p-4">
                <h2 className="text-sm font-semibold text-foreground">快速进入专业工作区</h2>
                <div className="mt-3 space-y-2">
                  {[
                    {
                      title: '策划计划与甘特协同 (P09–P10)',
                      desc: '默认表格主视图 + 同步甘特图，操作同一 WBS 模型',
                      icon: CalendarRange,
                      to: `/projects/${project.id}/planning?stage=${activeStage.id}`,
                    },
                    {
                      title: '工作包任务分解与派工 (P11)',
                      desc: '按已发布工作包分解叶任务、校核资格与负荷门禁',
                      icon: GitBranch,
                      to: `/projects/${project.id}/dispatch?stage=${activeStage.id}`,
                    },
                    {
                      title: '设计校审专注空间 (P13 Studio)',
                      desc: '聚焦图纸/计算书成果、批注定位与三阶质量闭环',
                      icon: CheckSquare,
                      to: '/studio/review/rev-dam-stab',
                    },
                  ].map((entry) => (
                    <button
                      key={entry.title}
                      type="button"
                      onClick={() => navigate(entry.to)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-background p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/[0.04]"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <entry.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-foreground">
                            {entry.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">{entry.desc}</div>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </ProjectWorkspaceLayout>
  );
};
