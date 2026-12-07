import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  validateWorkloadVerdict,
  type PersonWorkloadRecord,
} from '@swhi/production-domain';
import {
  ActionBar,
  AppLayout,
  AppToolbar,
  Button,
  Inspector,
  InspectorField,
  InspectorSection,
  Navigator,
  NavigatorItem,
  NavigatorSection,
  StatePanel,
} from '@swhi/system-ui';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FolderKanban,
  Gauge,
  Map as MapIcon,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useS01Workspace } from '../../bootstrap/workspace';
import { ReviewBannerControls } from '../../components/ReviewBannerControls';
import { StatusPill } from '../../components/StatusPill';
import { useS01UiStore } from '../../stores/ui-store';

const TIMELINE_START = '2026-12-01';
const TIMELINE_DAYS = 22;

function pctOffset(dateIso: string): number {
  const diff =
    (new Date(`${dateIso}T00:00:00Z`).getTime() -
      new Date(`${TIMELINE_START}T00:00:00Z`).getTime()) /
    86_400_000;
  return Math.max(0, Math.min(100, (diff / TIMELINE_DAYS) * 100));
}

function pctWidth(startIso: string, endIso: string): number {
  const diff =
    (new Date(`${endIso}T00:00:00Z`).getTime() -
      new Date(`${startIso}T00:00:00Z`).getTime()) /
      86_400_000 +
    1;
  return Math.max(4, Math.min(100, (diff / TIMELINE_DAYS) * 100));
}

export const WorkloadCheckView: React.FC = () => {
  const navigate = useNavigate();
  const { repository, setWindowTitle, setWindowDirty, publishContext } = useS01Workspace();
  const navigatorOpen = useS01UiStore((s) => s.navigatorOpen);
  const inspectorOpen = useS01UiStore((s) => s.inspectorOpen);
  const toggleNavigator = useS01UiStore((s) => s.toggleNavigator);
  const toggleInspector = useS01UiStore((s) => s.toggleInspector);
  const setInspectorOpen = useS01UiStore((s) => s.setInspectorOpen);
  const scenario = useS01UiStore((s) => s.scenario);
  const setScenario = useS01UiStore((s) => s.setScenario);

  const [records, setRecords] = useState<PersonWorkloadRecord[]>([]);
  const [disciplineFilter, setDisciplineFilter] = useState('全部专业');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);

  // Manual verification draft state (P12)
  const [availableDays, setAvailableDays] = useState<string>('');
  const [source, setSource] = useState<string>('');
  const [asOfDate, setAsOfDate] = useState<string>('2026-12-07');
  const [scopeComplete, setScopeComplete] = useState<boolean>(false);
  const [coordinationNote, setCoordinationNote] = useState<string>('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setWindowTitle('跨项目负荷核对 · 生产管理中心 (P12)');
    setWindowDirty(false);
    void repository.listWorkloadRecords().then((list) => {
      setRecords(list);
      setSelectedPersonId(list[0]?.personId ?? null);
    });
  }, [repository, setWindowTitle, setWindowDirty]);

  const filteredRecords = useMemo(
    () =>
      records.filter((r) =>
        disciplineFilter === '全部专业' ? true : r.discipline === disciplineFilter
      ),
    [records, disciplineFilter]
  );

  const selected = useMemo(
    () => filteredRecords.find((r) => r.personId === selectedPersonId) ?? filteredRecords[0] ?? null,
    [filteredRecords, selectedPersonId]
  );

  useEffect(() => {
    if (!selected) return;
    setAvailableDays(
      selected.manualCheck.availableDays !== null ? String(selected.manualCheck.availableDays) : ''
    );
    setSource(selected.manualCheck.source);
    setAsOfDate(selected.manualCheck.asOfDate || '2026-12-07');
    setScopeComplete(selected.manualCheck.assignmentScopeComplete);
    setCoordinationNote(selected.manualCheck.coordinationNote);
    setFeedback(null);

    publishContext({
      type: 's01.workload-check',
      id: `${selected.personId}:${selected.proposedTaskId}`,
      label: `负荷核对 · ${selected.personName}`,
      attributes: {
        person: selected.personName,
        discipline: selected.discipline,
        proposedDays: selected.proposedDays,
        verdict: selected.manualCheck.verdict,
      },
    });
  }, [selected, publishContext]);

  const submitVerdict = async (verdict: '可安排' | '需协调') => {
    if (!selected) return;
    const parsedDays = availableDays.trim() === '' ? null : Number(availableDays);
    const issues = validateWorkloadVerdict(selected, {
      verdict,
      availableDays: parsedDays,
      source,
      asOfDate,
      assignmentScopeComplete: scopeComplete,
      coordinationNote,
    });
    if (issues.length > 0) {
      setFeedback({ kind: 'err', text: issues[0]!.message });
      return;
    }

    const updated = await repository.submitWorkloadVerdict(selected.personId, selected.proposedTaskId, {
      verdict,
      availableDays: parsedDays,
      source: source.trim(),
      asOfDate: asOfDate.trim(),
      assignmentScopeComplete: scopeComplete,
      coordinationNote: coordinationNote.trim(),
      checkedBy: '生产管理部 · 核对员',
      checkedAt: '2026-12-07 15:45',
    });
    setRecords((prev) => prev.map((r) => (r.personId === updated.personId ? updated : r)));
    setFeedback({
      kind: 'ok',
      text: `已记录人工核对结论「${verdict}」（职责分离：请由专业负责人返回 P11 派工页执行派发）。`,
    });
  };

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
            aria-selected="false"
            data-testid="mode-tab-library"
            onClick={() => navigate('/library')}
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <FolderKanban className="h-3.5 w-3.5" />
            项目资源库
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="true"
            data-testid="mode-tab-production"
            onClick={() => navigate('/production/workload')}
            className="inline-flex h-7 items-center gap-1.5 rounded-md bg-background px-2.5 text-xs font-medium text-foreground shadow-sm"
          >
            <Gauge className="h-3.5 w-3.5 text-primary" />
            生产管理中心
          </button>
        </div>
      }
      right={<ReviewBannerControls />}
    />
  );

  const navigator = (
    <Navigator>
      <NavigatorSection title="跨项目生产模块">
        <NavigatorItem
          icon={<Users className="h-3.5 w-3.5" />}
          label="跨项目负荷核对 (P12)"
          badge={records.length}
          active
        />
        <NavigatorItem
          icon={<CalendarClock className="h-3.5 w-3.5" />}
          label="工时填报与审批 (P03–P04)"
          badge="S6"
          disabled
          className="opacity-55"
        />
        <NavigatorItem
          icon={<MapIcon className="h-3.5 w-3.5" />}
          label="全项目 GIS 地图 (P20)"
          badge="S6"
          disabled
          className="opacity-55"
        />
      </NavigatorSection>

      <NavigatorSection title="按专业筛选人员">
        {['全部专业', '水工', '机电'].map((d) => (
          <NavigatorItem
            key={d}
            label={d}
            active={disciplineFilter === d}
            onClick={() => setDisciplineFilter(d)}
          />
        ))}
      </NavigatorSection>

      <NavigatorSection title="待核对人员队列">
        {filteredRecords.map((rec) => (
          <NavigatorItem
            key={rec.personId}
            data-testid={`workload-person-${rec.personId}`}
            label={`${rec.personName} · ${rec.discipline}`}
            badge={rec.manualCheck.verdict}
            active={selected?.personId === rec.personId}
            onClick={() => setSelectedPersonId(rec.personId)}
          />
        ))}
      </NavigatorSection>
    </Navigator>
  );

  const inspector = selected && scenario === 'normal' ? (
    <Inspector
      title={`人工负荷核对 · ${selected.personName}`}
      subtitle={`${selected.discipline} · 资格 ${selected.qualificationRef}`}
      badge={<StatusPill label={selected.manualCheck.verdict} />}
      onClose={() => setInspectorOpen(false)}
    >
      <InspectorSection title="拟派任务摘要（受限视角）">
        <InspectorField label="所属项目" value={selected.proposedProjectName} />
        <InspectorField label="拟派任务" value={selected.proposedTaskTitle} />
        <InspectorField label="拟派预计工日" value={`${selected.proposedDays} 工日`} mono />
        <InspectorField
          label="拟派时间窗"
          value={`${selected.proposedStart} ~ ${selected.proposedEnd}`}
          mono
        />
        <InspectorField label="外系统考勤/出差" value={selected.externalAttendanceStatus} />
      </InspectorSection>

      <InspectorSection title="人工核对依据表单（P12 硬约束）">
        <div className="space-y-2.5 text-xs">
          <label className="block space-y-1">
            <span className="text-[11px] text-muted-foreground">
              人工核实可用工日（外系统未取得时必填，须 ≥ 拟派 {selected.proposedDays} 工日）
            </span>
            <input
              type="number"
              min={0}
              step={0.5}
              data-testid="workload-available-days"
              value={availableDays}
              onChange={(e) => setAvailableDays(e.target.value)}
              placeholder="例如 6"
              className="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-muted-foreground">信息来源（如专业例会 / 部门台账）</span>
            <input
              type="text"
              data-testid="workload-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="填写核实来源"
              className="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-muted-foreground">核对截止日期</span>
            <input
              type="date"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              className="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground"
            />
          </label>

          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-border bg-muted/35 p-2.5 text-[11px] text-foreground">
            <input
              type="checkbox"
              data-testid="workload-scope-complete"
              checked={scopeComplete}
              onChange={(e) => setScopeComplete(e.target.checked)}
              className="mt-0.5"
            />
            <span>已核对当前在手跨项目任务范围完整，未遗漏外业/出差安排</span>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-muted-foreground">冲突说明与协调意见</span>
            <textarea
              rows={3}
              data-testid="workload-note"
              value={coordinationNote}
              onChange={(e) => setCoordinationNote(e.target.value)}
              placeholder="记录重叠任务的协调结论或改期建议…"
              className="w-full rounded-lg border border-input bg-background p-2 text-xs text-foreground"
            />
          </label>
        </div>
      </InspectorSection>
    </Inspector>
  ) : null;

  const actionBar =
    scenario === 'normal' && selected ? (
      <ActionBar
        status={
          feedback ? (
            <span
              className={`inline-flex items-center gap-1 ${
                feedback.kind === 'err'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {feedback.kind === 'err' ? (
                <AlertTriangle className="h-3.5 w-3.5" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {feedback.text}
            </span>
          ) : (
            <span>P12 职责分离：本页仅输出负荷核对结论，不提供直接派工按钮</span>
          )
        }
      >
        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate('/projects/proj-hydropower-01/dispatch')}
        >
          返回 P11 派工页
        </Button>
        <Button
          size="sm"
          variant="outline"
          data-testid="workload-verdict-coordinate"
          onClick={() => void submitVerdict('需协调')}
        >
          判定：需协调
        </Button>
        <Button
          size="sm"
          data-testid="workload-verdict-approve"
          onClick={() => void submitVerdict('可安排')}
        >
          判定：可安排
        </Button>
      </ActionBar>
    ) : undefined;

  return (
    <AppLayout
      toolbar={toolbar}
      navigator={navigator}
      inspector={inspector}
      actionBar={actionBar}
      navigatorOpen={navigatorOpen}
      inspectorOpen={inspectorOpen}
    >
      {scenario !== 'normal' ? (
        <StatePanel
          state={scenario}
          actionLabel="恢复正常评审态"
          onAction={() => setScenario('normal')}
        />
      ) : (
        <div className="space-y-4 p-4" data-testid="workload-canvas">
          {/* Mandatory P12 Honesty & Rule Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <span className="font-semibold">人工负荷核对模式（严禁虚构自动精确负荷率）：</span>
                外系统考勤/出差接口（IF03）当前状态为 <strong>「未取得」</strong>，绝不默认按 0
                负荷处理；须结合跨项目时间轴并登记人工核实依据后出具结论。
              </div>
            </div>
          </div>

          {/* Cross-Project Personnel Timeline Cards */}
          <div className="space-y-3">
            {filteredRecords.map((rec) => {
              const isSelected = selected?.personId === rec.personId;
              const overlapCount = rec.allocations.filter(
                (a) => a.windowRelation === '时间重叠'
              ).length;
              return (
                <div
                  key={rec.personId}
                  data-testid={`workload-card-${rec.personId}`}
                  onClick={() => setSelectedPersonId(rec.personId)}
                  className={`cursor-pointer rounded-2xl border p-4 transition-all ${
                    isSelected
                      ? 'border-primary bg-primary/[0.04] ring-1 ring-primary/25'
                      : 'border-border bg-card hover:border-foreground/20'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-semibold text-foreground">{rec.personName}</span>
                      <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        {rec.discipline}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        外系统考勤：{rec.externalAttendanceStatus}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      {overlapCount > 0 && <StatusPill label="时间重叠" />}
                      <span className="tabular-nums text-muted-foreground">
                        拟派 {rec.proposedDays} 工日
                      </span>
                      <StatusPill label={rec.manualCheck.verdict} />
                    </div>
                  </div>

                  {/* Timeline Header */}
                  <div className="mt-2.5 flex items-center justify-between text-[10.5px] font-mono text-muted-foreground">
                    <span>12/01</span>
                    <span>12/08</span>
                    <span>12/15</span>
                    <span>12/22</span>
                  </div>

                  <div className="mt-1.5 space-y-2">
                    {rec.allocations.map((al) => (
                      <div key={al.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11.5px]">
                          <div className="min-w-0 truncate">
                            <span className="font-medium text-foreground">{al.projectName}</span>
                            <span className="mx-1.5 text-muted-foreground">·</span>
                            <span className="text-muted-foreground">{al.taskTitle}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2 text-[11px]">
                            <span className="font-mono tabular-nums text-muted-foreground">
                              {al.startDate.slice(5)}~{al.endDate.slice(5)} ({al.plannedDays}d)
                            </span>
                            <StatusPill label={al.windowRelation} />
                          </div>
                        </div>
                        <div className="relative h-5 w-full rounded-md bg-muted/45">
                          <div
                            style={{
                              left: `${pctOffset(al.startDate)}%`,
                              width: `${pctWidth(al.startDate, al.endDate)}%`,
                            }}
                            className={`absolute top-1 h-3 rounded-full ${
                              al.state === '拟派待核对'
                                ? 'border border-dashed border-primary bg-primary/35'
                                : al.windowRelation === '时间重叠'
                                  ? 'bg-rose-500/80'
                                  : 'bg-sky-500/80'
                            }`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </AppLayout>
  );
};
