import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { computeTaskCompletionRate, type ProjectRecord } from '@swhi/production-domain';
import {
  AppLayout,
  AppToolbar,
  Button,
  Inspector,
  InspectorField,
  InspectorSection,
  Navigator,
  NavigatorItem,
  NavigatorSection,
  QuickLook,
  ResourceBrowserHeader,
  StatePanel,
} from '@swhi/system-ui';
import {
  AlertCircle,
  Clock,
  Eye,
  FolderKanban,
  Gauge,
  LayoutGrid,
  Star,
  UserCheck,
} from 'lucide-react';
import { useS01Workspace } from '../../bootstrap/workspace';
import { ReviewBannerControls } from '../../components/ReviewBannerControls';
import { StatusPill } from '../../components/StatusPill';
import { useS01UiStore, type LibraryCollection } from '../../stores/ui-store';

const STAGE_FILTERS = ['全部阶段', '可行性研究', '初步设计', '施工图设计', '专项设计'];

export const ProjectLibraryView: React.FC = () => {
  const navigate = useNavigate();
  const { repository, setWindowTitle, setWindowDirty, publishContext } = useS01Workspace();

  const navigatorOpen = useS01UiStore((s) => s.navigatorOpen);
  const inspectorOpen = useS01UiStore((s) => s.inspectorOpen);
  const toggleNavigator = useS01UiStore((s) => s.toggleNavigator);
  const toggleInspector = useS01UiStore((s) => s.toggleInspector);
  const setInspectorOpen = useS01UiStore((s) => s.setInspectorOpen);
  const viewMode = useS01UiStore((s) => s.libraryViewMode);
  const setViewMode = useS01UiStore((s) => s.setLibraryViewMode);
  const collection = useS01UiStore((s) => s.libraryCollection);
  const setCollection = useS01UiStore((s) => s.setLibraryCollection);
  const search = useS01UiStore((s) => s.librarySearch);
  const setSearch = useS01UiStore((s) => s.setLibrarySearch);
  const stageFilter = useS01UiStore((s) => s.libraryStageFilter);
  const setStageFilter = useS01UiStore((s) => s.setLibraryStageFilter);
  const selectedId = useS01UiStore((s) => s.selectedProjectId);
  const setSelectedId = useS01UiStore((s) => s.setSelectedProjectId);
  const quickLookOpen = useS01UiStore((s) => s.quickLookOpen);
  const setQuickLookOpen = useS01UiStore((s) => s.setQuickLookOpen);
  const scenario = useS01UiStore((s) => s.scenario);
  const setScenario = useS01UiStore((s) => s.setScenario);

  const [projects, setProjects] = useState<ProjectRecord[]>([]);

  useEffect(() => {
    setWindowTitle('项目资源库 · S01 生产项目管理');
    setWindowDirty(false);
    void repository.listProjects().then((list) => {
      setProjects(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0]!.id);
      }
    });
  }, [repository, setWindowTitle, setWindowDirty, selectedId, setSelectedId]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (collection === 'mine' && p.chiefDesignerId !== 'p-chen') return false;
      if (collection === 'favorites' && !p.favorite) return false;
      if (collection === 'recent' && !p.recentAccessedAt) return false;
      if (collection === 'attention' && p.health !== '需关注' && p.health !== '进度预警') return false;

      if (stageFilter !== '全部阶段' && !p.stages.some((st) => st.stageType === stageFilter)) {
        return false;
      }

      if (q) {
        const hay = `${p.projectCode} ${p.name} ${p.chiefDesignerName} ${p.region} ${p.basin} ${p.projectType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [projects, collection, stageFilter, search]);

  const selectedProject = useMemo(
    () => filteredProjects.find((p) => p.id === selectedId) ?? filteredProjects[0] ?? null,
    [filteredProjects, selectedId]
  );

  useEffect(() => {
    if (!selectedProject) return;
    const latestStage = selectedProject.stages[selectedProject.stages.length - 1]!;
    publishContext({
      type: 's01.project',
      id: selectedProject.id,
      label: selectedProject.name,
      attributes: {
        projectCode: selectedProject.projectCode,
        stage: latestStage.stageName,
        chiefDesigner: selectedProject.chiefDesignerName,
        health: selectedProject.health,
      },
    });
  }, [selectedProject, publishContext]);

  // Finder keyboard navigation: ArrowUp / ArrowDown to move selection, Space for QuickLook, Enter to open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (filteredProjects.length === 0) return;

      const idx = filteredProjects.findIndex((p) => p.id === selectedProject?.id);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = filteredProjects[Math.min(filteredProjects.length - 1, Math.max(0, idx + 1))];
        if (next) setSelectedId(next.id);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = filteredProjects[Math.max(0, idx - 1)];
        if (prev) setSelectedId(prev.id);
      } else if (e.key === ' ' && selectedProject) {
        e.preventDefault();
        setQuickLookOpen(!quickLookOpen);
      } else if (e.key === 'Enter' && selectedProject && !quickLookOpen) {
        e.preventDefault();
        const latestStage = selectedProject.stages[selectedProject.stages.length - 1]!;
        navigate(`/projects/${selectedProject.id}/overview?stage=${latestStage.id}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredProjects, selectedProject, quickLookOpen, setSelectedId, setQuickLookOpen, navigate]);

  const handleToggleFavorite = async (projectId: string) => {
    const updated = await repository.toggleProjectFavorite(projectId);
    if (!updated) return;
    setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
  };

  const openProject = (proj: ProjectRecord, section: 'overview' | 'planning' | 'dispatch' = 'overview') => {
    const latestStage = proj.stages[proj.stages.length - 1]!;
    navigate(`/projects/${proj.id}/${section}?stage=${latestStage.id}`);
  };

  const counts = useMemo(
    () => ({
      all: projects.length,
      mine: projects.filter((p) => p.chiefDesignerId === 'p-chen').length,
      favorites: projects.filter((p) => p.favorite).length,
      recent: projects.filter((p) => Boolean(p.recentAccessedAt)).length,
      attention: projects.filter((p) => p.health === '需关注' || p.health === '进度预警').length,
    }),
    [projects]
  );

  const toolbar = (
    <AppToolbar
      navigatorOpen={navigatorOpen}
      onToggleNavigator={toggleNavigator}
      inspectorOpen={inspectorOpen}
      onToggleInspector={toggleInspector}
      left={
        <div
          role="tablist"
          aria-label="S01 核心工作模式"
          className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected="true"
            data-testid="mode-tab-library"
            onClick={() => navigate('/library')}
            className="inline-flex h-7 items-center gap-1.5 rounded-md bg-background px-2.5 text-xs font-medium text-foreground shadow-sm"
          >
            <FolderKanban className="h-3.5 w-3.5 text-primary" />
            项目资源库
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="false"
            data-testid="mode-tab-production"
            onClick={() => navigate('/production/workload')}
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <Gauge className="h-3.5 w-3.5" />
            生产管理中心
          </button>
        </div>
      }
      right={<ReviewBannerControls />}
    />
  );

  const navigator = (
    <Navigator
      footer={
        <div className="text-[11px] leading-relaxed text-muted-foreground">
          快捷键：<kbd className="rounded border border-border px-1">↑↓</kbd> 切换 ·{' '}
          <kbd className="rounded border border-border px-1">Space</kbd> 快览 ·{' '}
          <kbd className="rounded border border-border px-1">Enter</kbd> 进入
        </div>
      }
    >
      <NavigatorSection title="资源集合">
        {(
          [
            { id: 'all', label: '全部授权项目', icon: LayoutGrid, badge: counts.all },
            { id: 'mine', label: '我负责的项目', icon: UserCheck, badge: counts.mine },
            { id: 'favorites', label: '已收藏项目', icon: Star, badge: counts.favorites },
            { id: 'recent', label: '最近访问', icon: Clock, badge: counts.recent },
            { id: 'attention', label: '关注与预警', icon: AlertCircle, badge: counts.attention },
          ] as Array<{ id: LibraryCollection; label: string; icon: React.ComponentType<{ className?: string }>; badge: number }>
        ).map(({ id, label, icon: Icon, badge }) => (
          <NavigatorItem
            key={id}
            data-testid={`library-collection-${id}`}
            icon={<Icon className="h-3.5 w-3.5" />}
            label={label}
            badge={badge}
            active={collection === id}
            onClick={() => setCollection(id)}
          />
        ))}
      </NavigatorSection>

      <NavigatorSection title="工程阶段筛选">
        {STAGE_FILTERS.map((st) => (
          <NavigatorItem
            key={st}
            label={st}
            active={stageFilter === st}
            onClick={() => setStageFilter(st)}
          />
        ))}
      </NavigatorSection>
    </Navigator>
  );

  const inspector = selectedProject && scenario === 'normal' ? (
    <Inspector
      title={selectedProject.name}
      subtitle={selectedProject.projectCode}
      badge={<StatusPill label={selectedProject.health} />}
      onClose={() => setInspectorOpen(false)}
      footer={
        <div className="space-y-2">
          <Button
            size="sm"
            className="w-full"
            data-testid="inspector-open-project"
            onClick={() => openProject(selectedProject, 'overview')}
          >
            打开项目工作空间
          </Button>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => openProject(selectedProject, 'planning')}
            >
              策划计划
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => openProject(selectedProject, 'dispatch')}
            >
              任务派工
            </Button>
          </div>
        </div>
      }
    >
      <InspectorSection
        title="基础标识"
        action={
          <button
            type="button"
            onClick={() => void handleToggleFavorite(selectedProject.id)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <Star
              className={`h-3 w-3 ${selectedProject.favorite ? 'fill-amber-400 text-amber-500' : ''}`}
            />
            {selectedProject.favorite ? '已收藏' : '收藏'}
          </button>
        }
      >
        <InspectorField label="统一工程编码" value={selectedProject.projectCode} mono />
        <InspectorField label="工程类型" value={selectedProject.projectType} />
        <InspectorField label="区域 / 流域" value={`${selectedProject.region} · ${selectedProject.basin}`} />
        <InspectorField label="项目设总" value={selectedProject.chiefDesignerName} />
        {selectedProject.deputyChiefName && (
          <InspectorField label="副设总" value={selectedProject.deputyChiefName} />
        )}
      </InspectorSection>

      <InspectorSection title="阶段与任务完成度">
        <InspectorField
          label="叶任务完成率"
          value={computeTaskCompletionRate(selectedProject).label}
          mono
        />
        <InspectorField
          label="近期里程碑"
          value={
            selectedProject.nearestMilestone
              ? `${selectedProject.nearestMilestone.targetDate}`
              : '暂无'
          }
          mono
        />
        <div className="rounded-xl border border-border bg-muted/40 p-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
          {selectedProject.nearestMilestone
            ? `近期节点：${selectedProject.nearestMilestone.title}`
            : '当前阶段尚未发布里程碑基线'}
        </div>
      </InspectorSection>

      <InspectorSection title="包含阶段（共用工程编码）">
        <div className="space-y-1.5">
          {selectedProject.stages.map((st) => (
            <div
              key={st.id}
              className="flex items-center justify-between rounded-xl border border-border bg-background px-2.5 py-2 text-xs"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-foreground">{st.stageName}</div>
                <div className="text-[11px] tabular-nums text-muted-foreground">
                  {st.plannedStart} ~ {st.plannedEnd}
                </div>
              </div>
              <StatusPill label={st.status} />
            </div>
          ))}
        </div>
      </InspectorSection>

      <InspectorSection title="合同来源（只读）">
        <div className="rounded-xl border border-border bg-muted/30 p-2.5 text-[11.5px] text-muted-foreground">
          <div className="font-medium text-foreground">{selectedProject.customerName}</div>
          <div className="mt-1">{selectedProject.contractRef}</div>
        </div>
      </InspectorSection>
    </Inspector>
  ) : null;

  const renderContent = () => {
    if (scenario !== 'normal') {
      return (
        <StatePanel
          state={scenario}
          actionLabel="恢复正常评审态"
          onAction={() => setScenario('normal')}
        />
      );
    }

    if (filteredProjects.length === 0) {
      return (
        <StatePanel
          state="empty"
          title="没有匹配的工程项目"
          description="请尝试清除搜索关键词或切换左侧项目集合。"
          actionLabel="重置筛选"
          onAction={() => {
            setSearch('');
            setCollection('all');
            setStageFilter('全部阶段');
          }}
        />
      );
    }

    if (viewMode === 'table') {
      return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/35 text-[11px] font-medium text-muted-foreground">
                <th className="py-2 pl-4 pr-2">工程编码 / 项目名称</th>
                <th className="px-2 py-2">当前阶段</th>
                <th className="px-2 py-2">设总</th>
                <th className="px-2 py-2">区域</th>
                <th className="px-2 py-2 text-right">叶任务完成率</th>
                <th className="px-2 py-2">近期节点</th>
                <th className="py-2 pl-2 pr-4 text-right">状态</th>
              </tr>
            </thead>
            <tbody>
              {filteredProjects.map((proj) => {
                const latestStage = proj.stages[proj.stages.length - 1]!;
                const comp = computeTaskCompletionRate(proj);
                const isSelected = selectedProject?.id === proj.id;
                return (
                  <tr
                    key={proj.id}
                    data-testid={`project-row-${proj.id}`}
                    data-selected={String(isSelected)}
                    onClick={() => setSelectedId(proj.id)}
                    onDoubleClick={() => openProject(proj, 'overview')}
                    className={`cursor-pointer border-b border-border/60 transition-colors ${
                      isSelected ? 'bg-primary/10' : 'hover:bg-muted/40'
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={`收藏 ${proj.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleFavorite(proj.id);
                          }}
                          className="text-muted-foreground hover:text-amber-500"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${proj.favorite ? 'fill-amber-400 text-amber-500' : ''}`}
                          />
                        </button>
                        <div className="min-w-0">
                          <div className="truncate font-medium text-foreground">{proj.name}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {proj.projectCode}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-foreground/90">{latestStage.stageType}</td>
                    <td className="px-2 py-2.5 text-foreground/90">{proj.chiefDesignerName}</td>
                    <td className="px-2 py-2.5 text-muted-foreground">{proj.region}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-foreground/90">
                      {comp.label}
                    </td>
                    <td className="px-2 py-2.5 tabular-nums text-muted-foreground">
                      {proj.nearestMilestone
                        ? `${proj.nearestMilestone.targetDate} · ${proj.nearestMilestone.title}`
                        : '—'}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right">
                      <StatusPill label={proj.health} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    if (viewMode === 'cards') {
      return (
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredProjects.map((proj) => {
            const latestStage = proj.stages[proj.stages.length - 1]!;
            const comp = computeTaskCompletionRate(proj);
            const isSelected = selectedProject?.id === proj.id;
            return (
              <div
                key={proj.id}
                data-testid={`project-card-${proj.id}`}
                onClick={() => setSelectedId(proj.id)}
                onDoubleClick={() => openProject(proj, 'overview')}
                className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                  isSelected
                    ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/30'
                    : 'border-border bg-card hover:border-foreground/20'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-muted-foreground">{proj.projectCode}</div>
                    <div className="mt-0.5 truncate text-[13.5px] font-semibold text-foreground">
                      {proj.name}
                    </div>
                  </div>
                  <StatusPill label={proj.health} />
                </div>
                <p className="mt-2 line-clamp-2 text-[11.5px] leading-relaxed text-muted-foreground">
                  {proj.engineeringTraits}
                </p>
                <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground">
                  <span>
                    {latestStage.stageType} · 设总 {proj.chiefDesignerName}
                  </span>
                  <span className="font-medium tabular-nums text-foreground">{comp.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    // Linear-style compact list view
    return (
      <div className="divide-y divide-border/70">
        {filteredProjects.map((proj) => {
          const latestStage = proj.stages[proj.stages.length - 1]!;
          const comp = computeTaskCompletionRate(proj);
          const isSelected = selectedProject?.id === proj.id;
          return (
            <div
              key={proj.id}
              onClick={() => setSelectedId(proj.id)}
              onDoubleClick={() => openProject(proj, 'overview')}
              className={`flex cursor-pointer items-center justify-between gap-4 px-4 py-2.5 transition-colors ${
                isSelected ? 'bg-primary/10' : 'hover:bg-muted/40'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="w-32 shrink-0 font-mono text-[11.5px] text-muted-foreground">
                  {proj.projectCode}
                </span>
                <span className="truncate font-medium text-foreground">{proj.name}</span>
                <span className="hidden rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground sm:inline">
                  {latestStage.stageType}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-3 text-xs">
                <span className="hidden text-muted-foreground md:inline">{proj.chiefDesignerName}</span>
                <span className="w-24 text-right tabular-nums text-muted-foreground">{comp.label}</span>
                <StatusPill label={proj.health} />
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <AppLayout
        toolbar={toolbar}
        navigator={navigator}
        inspector={inspector}
        navigatorOpen={navigatorOpen}
        inspectorOpen={inspectorOpen}
      >
        <ResourceBrowserHeader
          title="工程项目资源库"
          count={scenario === 'normal' ? filteredProjects.length : 0}
          searchValue={search}
          onSearchChange={setSearch}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          actions={
            selectedProject && (
              <Button
                size="sm"
                variant="outline"
                data-testid="library-quicklook-btn"
                onClick={() => setQuickLookOpen(true)}
              >
                <Eye className="h-3.5 w-3.5" />
                快览 (Space)
              </Button>
            )
          }
          filters={
            <>
              {STAGE_FILTERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStageFilter(st)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                    stageFilter === st
                      ? 'border-primary bg-primary/12 font-medium text-primary'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {st}
                </button>
              ))}
            </>
          }
        />
        {renderContent()}
      </AppLayout>

      {selectedProject && (
        <QuickLook
          open={quickLookOpen}
          onOpenChange={setQuickLookOpen}
          title={selectedProject.name}
          subtitle={`${selectedProject.projectCode} · ${selectedProject.region} · 设总 ${selectedProject.chiefDesignerName}`}
          primaryActionLabel="进入项目工作空间"
          onPrimaryAction={() => {
            setQuickLookOpen(false);
            openProject(selectedProject, 'overview');
          }}
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-border bg-muted/40 p-2.5">
                <div className="text-[11px] text-muted-foreground">当前状态</div>
                <div className="mt-1">
                  <StatusPill label={selectedProject.health} />
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-2.5">
                <div className="text-[11px] text-muted-foreground">叶任务完成率</div>
                <div className="mt-1 font-semibold tabular-nums text-foreground">
                  {computeTaskCompletionRate(selectedProject).label}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-2.5">
                <div className="text-[11px] text-muted-foreground">阶段数量</div>
                <div className="mt-1 font-semibold tabular-nums text-foreground">
                  {selectedProject.stages.length} 个阶段
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <div className="text-[11px] font-semibold text-muted-foreground">工程特征与设计条件</div>
              <p className="mt-1 leading-relaxed text-foreground">{selectedProject.engineeringTraits}</p>
            </div>

            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <div className="text-[11px] font-semibold text-muted-foreground">合同来源（只读）</div>
              <div className="mt-1 text-foreground">
                {selectedProject.customerName} · {selectedProject.contractRef}
              </div>
            </div>
          </div>
        </QuickLook>
      )}
    </>
  );
};
