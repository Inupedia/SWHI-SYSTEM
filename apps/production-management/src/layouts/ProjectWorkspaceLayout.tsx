import React from 'react';
import { useNavigate } from 'react-router-dom';
import type { ProjectRecord, ProjectStage } from '@swhi/production-domain';
import {
  AppLayout,
  AppToolbar,
  Navigator,
  NavigatorItem,
  NavigatorSection,
} from '@swhi/system-ui';
import {
  ArrowLeft,
  CalendarRange,
  CheckSquare,
  FileStack,
  FolderKanban,
  GitBranch,
  Layers,
  PackageCheck,
  Users,
} from 'lucide-react';
import { ReviewBannerControls } from '../components/ReviewBannerControls';
import { StatusPill } from '../components/StatusPill';
import { useS01UiStore } from '../stores/ui-store';

export type ProjectWorkspaceSection = 'overview' | 'planning' | 'dispatch';

export interface ProjectWorkspaceLayoutProps {
  project: ProjectRecord;
  stage: ProjectStage;
  onStageChange: (stageId: string) => void;
  activeSection: ProjectWorkspaceSection;
  toolbarCenter?: React.ReactNode;
  navigatorExtra?: React.ReactNode;
  inspector?: React.ReactNode;
  actionBar?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Xcode-inspired Project Workspace frame:
 *  - Persistent Project + Stage context bar at the top
 *  - Collapsible left business Navigator (or section-specific tree)
 *  - Collapsible right dynamic Inspector
 */
export const ProjectWorkspaceLayout: React.FC<ProjectWorkspaceLayoutProps> = ({
  project,
  stage,
  onStageChange,
  activeSection,
  toolbarCenter,
  navigatorExtra,
  inspector,
  actionBar,
  children,
}) => {
  const navigate = useNavigate();
  const navigatorOpen = useS01UiStore((s) => s.navigatorOpen);
  const inspectorOpen = useS01UiStore((s) => s.inspectorOpen);
  const toggleNavigator = useS01UiStore((s) => s.toggleNavigator);
  const toggleInspector = useS01UiStore((s) => s.toggleInspector);

  const toolbar = (
    <AppToolbar
      navigatorOpen={navigatorOpen}
      onToggleNavigator={toggleNavigator}
      inspectorOpen={inspector ? inspectorOpen : undefined}
      onToggleInspector={inspector ? toggleInspector : undefined}
      left={
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            data-testid="project-back-library"
            onClick={() => navigate('/library')}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">项目库</span>
          </button>
          <span className="text-border">/</span>
          <span className="truncate font-semibold text-foreground" data-testid="workspace-project-name">
            {project.name}
          </span>
          <select
            aria-label="切换项目阶段"
            data-testid="workspace-stage-select"
            value={stage.id}
            onChange={(e) => onStageChange(e.target.value)}
            className="h-7 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {project.stages.map((st) => (
              <option key={st.id} value={st.id}>
                {st.stageName}（{st.status}）
              </option>
            ))}
          </select>
          <StatusPill label={stage.status} className="hidden md:inline-flex" />
        </div>
      }
      center={toolbarCenter}
      right={<ReviewBannerControls />}
    />
  );

  const navigator = (
    <Navigator
      header={
        <div className="space-y-0.5">
          <div className="font-mono text-[11px] text-muted-foreground">{project.projectCode}</div>
          <div className="truncate text-xs font-semibold text-foreground">{stage.stageName}</div>
        </div>
      }
    >
      <NavigatorSection title="项目工作空间">
        <NavigatorItem
          data-testid="nav-project-overview"
          icon={<FolderKanban className="h-3.5 w-3.5" />}
          label="项目概览"
          active={activeSection === 'overview'}
          onClick={() => navigate(`/projects/${project.id}/overview?stage=${stage.id}`)}
        />
        <NavigatorItem
          data-testid="nav-project-planning"
          icon={<CalendarRange className="h-3.5 w-3.5" />}
          label="策划计划 (WBS)"
          badge={stage.publishedPlanVersion ?? '草稿'}
          active={activeSection === 'planning'}
          onClick={() => navigate(`/projects/${project.id}/planning?stage=${stage.id}`)}
        />
        <NavigatorItem
          data-testid="nav-project-dispatch"
          icon={<GitBranch className="h-3.5 w-3.5" />}
          label="任务分解与派工"
          active={activeSection === 'dispatch'}
          onClick={() => navigate(`/projects/${project.id}/dispatch?stage=${stage.id}`)}
        />
        <NavigatorItem
          data-testid="nav-project-studio"
          icon={<CheckSquare className="h-3.5 w-3.5" />}
          label="设计校审 Studio"
          badge="P13"
          onClick={() => navigate(`/studio/review/rev-dam-stab`)}
        />
      </NavigatorSection>

      {navigatorExtra}

      <NavigatorSection title="后续阶段模块（P07–P19）">
        <NavigatorItem
          icon={<FileStack className="h-3.5 w-3.5" />}
          label="来源材料 (P07)"
          badge="S7"
          disabled
          className="opacity-55"
        />
        <NavigatorItem
          icon={<Users className="h-3.5 w-3.5" />}
          label="项目团队 (P08)"
          badge="S4"
          disabled
          className="opacity-55"
        />
        <NavigatorItem
          icon={<Layers className="h-3.5 w-3.5" />}
          label="协同与提资 (P14)"
          badge="S7"
          disabled
          className="opacity-55"
        />
        <NavigatorItem
          icon={<PackageCheck className="h-3.5 w-3.5" />}
          label="交付与收尾 (P18)"
          badge="S7"
          disabled
          className="opacity-55"
        />
      </NavigatorSection>
    </Navigator>
  );

  return (
    <AppLayout
      toolbar={toolbar}
      navigator={navigator}
      inspector={inspector}
      actionBar={actionBar}
      navigatorOpen={navigatorOpen}
      inspectorOpen={inspectorOpen}
    >
      {children}
    </AppLayout>
  );
};
