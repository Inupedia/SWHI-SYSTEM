import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  resolveReviewTransition,
  type ReviewOpinion,
  type ReviewTaskDetail,
} from '@swhi/production-domain';
import {
  ActionBar,
  AppToolbar,
  Button,
  Inspector,
  InspectorSection,
  StatePanel,
  StudioLayout,
} from '@swhi/system-ui';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  MessageSquarePlus,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useS01Workspace } from '../../bootstrap/workspace';
import { ReviewBannerControls } from '../../components/ReviewBannerControls';
import { StatusPill } from '../../components/StatusPill';
import { useS01UiStore } from '../../stores/ui-store';

export const DesignReviewStudioView: React.FC = () => {
  const { taskId = 'rev-dam-stab' } = useParams();
  const navigate = useNavigate();
  const { repository, setWindowTitle, setWindowDirty, publishContext } = useS01Workspace();
  const navigatorOpen = useS01UiStore((s) => s.navigatorOpen);
  const inspectorOpen = useS01UiStore((s) => s.inspectorOpen);
  const toggleNavigator = useS01UiStore((s) => s.toggleNavigator);
  const toggleInspector = useS01UiStore((s) => s.toggleInspector);
  const setInspectorOpen = useS01UiStore((s) => s.setInspectorOpen);
  const scenario = useS01UiStore((s) => s.scenario);
  const setScenario = useS01UiStore((s) => s.setScenario);

  const [allTasks, setAllTasks] = useState<ReviewTaskDetail[]>([]);
  const [task, setTask] = useState<ReviewTaskDetail | null>(null);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [selectedOpinionId, setSelectedOpinionId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [zoom, setZoom] = useState(100);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    void repository.listReviewTasks().then((list) => setAllTasks(list));
  }, [repository]);

  useEffect(() => {
    setWindowDirty(false);
    setFeedback(null);
    void repository.getReviewTask(taskId).then((loaded) => {
      setTask(loaded);
      const f = loaded?.files[0];
      setActiveFileId(f?.id ?? null);
      setActiveSectionId(f?.sections[0]?.id ?? null);
      setSelectedOpinionId(loaded?.opinions[0]?.id ?? null);
      setReplyDrafts({});
    });
  }, [taskId, repository, setWindowDirty]);

  useEffect(() => {
    if (!task) return;
    setWindowTitle(`设计校审 Studio · ${task.title}`);
    publishContext({
      type: 's01.review-task',
      id: task.id,
      label: task.title,
      attributes: {
        project: task.projectName,
        status: task.status,
        batch: task.submissionBatch,
        openOpinions: task.opinions.filter((o) => o.status !== '已复核关闭').length,
      },
    });
  }, [task, setWindowTitle, publishContext]);

  const activeFile = useMemo(
    () => task?.files.find((f) => f.id === activeFileId) ?? task?.files[0] ?? null,
    [task, activeFileId]
  );

  const activeSection = useMemo(
    () => activeFile?.sections.find((s) => s.id === activeSectionId) ?? activeFile?.sections[0] ?? null,
    [activeFile, activeSectionId]
  );

  const hasUnsavedReplies = Object.values(replyDrafts).some((v) => v.trim().length > 0);

  useEffect(() => {
    setWindowDirty(hasUnsavedReplies);
  }, [hasUnsavedReplies, setWindowDirty]);

  const commitReply = async (opinionId: string) => {
    if (!task) return;
    const text = (replyDrafts[opinionId] ?? '').trim();
    if (!text) return;
    const nextTask: ReviewTaskDetail = {
      ...task,
      opinions: task.opinions.map((op) =>
        op.id === opinionId ? { ...op, reply: text, status: '已回复待审查' } : op
      ),
    };
    const saved = await repository.saveReviewTask(nextTask);
    setTask(saved);
    setReplyDrafts((prev) => {
      const next = { ...prev };
      delete next[opinionId];
      return next;
    });
    setFeedback({ kind: 'ok', text: '已保存逐条意见修改回复（状态：已回复待审查，未篡改历史意见）。' });
  };

  const toggleCloseOpinion = async (opinionId: string) => {
    if (!task) return;
    const nextTask: ReviewTaskDetail = {
      ...task,
      opinions: task.opinions.map((op) =>
        op.id === opinionId
          ? { ...op, status: op.status === '已复核关闭' ? '已回复待审查' : '已复核关闭' }
          : op
      ),
    };
    const saved = await repository.saveReviewTask(nextTask);
    setTask(saved);
  };

  const addReviewerOpinion = async () => {
    if (!task || !activeSection) return;
    const newOp: ReviewOpinion = {
      id: `op-${Date.now().toString(36)}`,
      stage: task.status === '审查中' || task.status === '待审查' ? '审查' : '校核',
      severity: '一般',
      location: activeSection.label,
      authorName: task.reviewerName,
      createdAt: '2026-12-07 15:40',
      content: '请补充规范条文引用页码并在计算汇总表中注明软件版本号。',
      reply: null,
      status: '待修改',
    };
    const nextTask: ReviewTaskDetail = { ...task, opinions: [newOp, ...task.opinions] };
    const saved = await repository.saveReviewTask(nextTask);
    setTask(saved);
    setSelectedOpinionId(newOp.id);
    setFeedback({ kind: 'ok', text: '已登记 1 条新校审意见。' });
  };

  const runTransition = async (
    action:
      | 'designer_submit_after_checker_rectification'
      | 'reviewer_reject'
      | 'reviewer_approve'
  ) => {
    if (!task) return;
    const res = resolveReviewTransition(task.status, action, task.opinions);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.reason });
      return;
    }
    const nextTask: ReviewTaskDetail = {
      ...task,
      status: res.nextStatus,
      submissionBatch:
        action === 'designer_submit_after_checker_rectification'
          ? 'V2.0（校核修改后直达审查 · TC020）'
          : task.submissionBatch,
    };
    const saved = await repository.saveReviewTask(nextTask);
    setTask(saved);
    setFeedback({
      kind: 'ok',
      text:
        action === 'designer_submit_after_checker_rectification'
          ? '已按 TC020 规则提交修改后成果并直接进入「待审查」（不回环校核）。'
          : `状态已正式流转至「${saved.status}」。`,
    });
  };

  if (!task) {
    return <StatePanel state="loading" />;
  }

  const header = (
    <AppToolbar
      navigatorOpen={navigatorOpen}
      onToggleNavigator={toggleNavigator}
      inspectorOpen={inspectorOpen}
      onToggleInspector={toggleInspector}
      left={
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            data-testid="studio-back-project"
            onClick={() => navigate(`/projects/${task.projectId}/overview`)}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回项目</span>
          </button>
          <span className="text-border">|</span>
          <select
            aria-label="切换办理任务"
            data-testid="studio-task-select"
            value={task.id}
            onChange={(e) => navigate(`/studio/review/${e.target.value}`)}
            className="h-7 max-w-[260px] rounded-lg border border-border bg-background px-2 text-xs font-semibold text-foreground"
          >
            {allTasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}（{t.status}）
              </option>
            ))}
          </select>
          <StatusPill label={task.status} />
        </div>
      }
      center={
        <div className="hidden items-center gap-1.5 text-xs text-muted-foreground xl:flex">
          <span>{task.submissionBatch}</span>
          <span>·</span>
          <span>第 {task.revisionRound} 轮修改</span>
          <span>·</span>
          <span>
            设计 {task.designerName} / 校核 {task.checkerName} / 审查 {task.reviewerName}
          </span>
        </div>
      }
      right={<ReviewBannerControls />}
    />
  );

  const rail = (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="border-b border-border px-3 py-2.5 text-[11px] font-semibold text-muted-foreground">
        本批次成果文件 ({task.files.length})
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-2.5">
        {task.files.map((file) => (
          <div key={file.id} className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setActiveFileId(file.id);
                setActiveSectionId(file.sections[0]?.id ?? null);
              }}
              className={`flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                activeFile?.id === file.id
                  ? 'bg-primary/12 font-semibold text-primary'
                  : 'text-foreground hover:bg-secondary/70'
              }`}
            >
              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <div className="truncate">{file.name}</div>
                <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                  {file.fileType} · {file.fileVersion} · {file.pageCount} 页
                </div>
              </div>
            </button>

            {activeFile?.id === file.id && (
              <div className="space-y-0.5 pl-4">
                {file.sections.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveSectionId(sec.id)}
                    className={`block w-full truncate rounded-lg px-2 py-1 text-left text-[11.5px] ${
                      activeSection?.id === sec.id
                        ? 'bg-secondary font-medium text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {sec.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* Table 023 Quality Checklist */}
        <div className="border-t border-border pt-3">
          <div className="px-1 text-[11px] font-semibold text-muted-foreground">
            表 023 运行卡核查项
          </div>
          <div className="mt-1.5 space-y-1.5">
            {task.form023Checklist.map((chk) => (
              <label
                key={chk.id}
                className="flex cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-secondary/50"
              >
                <input
                  type="checkbox"
                  checked={chk.checked}
                  onChange={() => {
                    setTask((prev) =>
                      prev
                        ? {
                            ...prev,
                            form023Checklist: prev.form023Checklist.map((c) =>
                              c.id === chk.id ? { ...c, checked: !c.checked } : c
                            ),
                          }
                        : prev
                    );
                  }}
                  className="mt-0.5"
                />
                <span className="leading-snug">{chk.label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  const inspector =
    scenario === 'normal' ? (
      <Inspector
        title="校审意见与闭环依据"
        subtitle={`共 ${task.opinions.length} 条 · 待修改 ${task.opinions.filter((o) => o.status === '待修改').length} 条`}
        onClose={() => setInspectorOpen(false)}
        footer={
          <Button
            size="sm"
            variant="outline"
            className="w-full"
            data-testid="studio-add-opinion"
            onClick={() => void addReviewerOpinion()}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            在当前图页新增校审意见
          </Button>
        }
      >
        <InspectorSection title="结构化校审意见（逐条回复，保留历史）">
          <div className="space-y-2.5">
            {task.opinions.map((op, index) => {
              const isSelected = selectedOpinionId === op.id;
              return (
                <div
                  key={op.id}
                  data-testid={`review-opinion-${op.id}`}
                  onClick={() => setSelectedOpinionId(op.id)}
                  className={`cursor-pointer rounded-xl border p-3 text-xs transition-all ${
                    isSelected
                      ? 'border-primary bg-primary/[0.05] ring-1 ring-primary/25'
                      : 'border-border bg-background hover:border-foreground/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-primary">
                        #{index + 1}
                      </span>
                      <StatusPill label={op.severity} />
                      <span className="text-[11px] text-muted-foreground">{op.stage}</span>
                    </div>
                    <StatusPill label={op.status} />
                  </div>

                  <div className="mt-1.5 text-[11px] text-muted-foreground">{op.location}</div>
                  <p className="mt-1 leading-relaxed text-foreground">{op.content}</p>

                  {op.reply ? (
                    <div className="mt-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-[11.5px] text-foreground/90">
                      <span className="font-medium text-primary">设计回复：</span>
                      {op.reply}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1.5" onClick={(e) => e.stopPropagation()}>
                      <textarea
                        rows={2}
                        data-testid={`opinion-reply-input-${op.id}`}
                        placeholder="按 TC020/TC021 填写本条具体修改说明…"
                        value={replyDrafts[op.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [op.id]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-input bg-background p-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        data-testid={`opinion-reply-save-${op.id}`}
                        disabled={!(replyDrafts[op.id] ?? '').trim()}
                        onClick={() => void commitReply(op.id)}
                      >
                        保存修改回复
                      </Button>
                    </div>
                  )}

                  {op.reply && (
                    <div className="mt-2 flex justify-end" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => void toggleCloseOpinion(op.id)}
                        className="text-[11px] font-medium text-primary hover:underline"
                      >
                        {op.status === '已复核关闭' ? '重新打开复核' : '标记审查复核关闭'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </InspectorSection>
      </Inspector>
    ) : null;

  const actionBar =
    scenario === 'normal' ? (
      <ActionBar
        dirty={hasUnsavedReplies}
        dirtyLabel="存在未保存的意见回复草稿"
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
                <AlertCircle className="h-3.5 w-3.5" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {feedback.text}
            </span>
          ) : (
            <span>
              TC020：校核退回修改后直接送「待审查」 · TC021：审查退回修改仅回「待审查」复审
            </span>
          )
        }
      >
        {task.status === '校核修改中' && (
          <Button
            size="sm"
            data-testid="studio-submit-to-review"
            onClick={() => void runTransition('designer_submit_after_checker_rectification')}
          >
            提交修改后成果 → 直达审查 (TC020)
          </Button>
        )}
        {(task.status === '待审查' || task.status === '审查中') && (
          <>
            <Button
              size="sm"
              variant="outline"
              data-testid="studio-reviewer-reject"
              onClick={() => void runTransition('reviewer_reject')}
            >
              审查退回修改 (TC021)
            </Button>
            <Button
              size="sm"
              data-testid="studio-reviewer-approve"
              onClick={() => void runTransition('reviewer_approve')}
            >
              审查通过 → 已完成
            </Button>
          </>
        )}
      </ActionBar>
    ) : undefined;

  return (
    <StudioLayout
      header={header}
      rail={rail}
      railOpen={navigatorOpen}
      inspector={inspector}
      inspectorOpen={inspectorOpen}
      actionBar={actionBar}
    >
      {scenario !== 'normal' ? (
        <StatePanel
          state={scenario}
          actionLabel="恢复正常评审态"
          onAction={() => setScenario('normal')}
        />
      ) : (
        <div className="flex h-full flex-col p-4" data-testid="studio-canvas-content">
          {/* Canvas sub-toolbar */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-medium text-foreground">
              {activeFile?.name} · <span className="text-muted-foreground">{activeSection?.label}</span>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-0.5">
              <button
                type="button"
                aria-label="缩小"
                onClick={() => setZoom((z) => Math.max(80, z - 10))}
                className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-11 text-center font-mono text-[11px] tabular-nums">{zoom}%</span>
              <button
                type="button"
                aria-label="放大"
                onClick={() => setZoom((z) => Math.min(130, z + 10))}
                className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Interactive Engineering Deliverable Preview Sheet */}
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div
              style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'center center' }}
              className="relative w-full max-w-3xl rounded-xl border border-border bg-background p-6 transition-transform duration-150"
            >
              {/* Subtle engineering blueprint grid */}
              <div
                className="relative min-h-[360px] rounded-lg border border-dashed border-border p-5"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, hsl(var(--border) / 0.35) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--border) / 0.35) 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              >
                <div className="flex items-center justify-between border-b border-border pb-2 text-[11px] text-muted-foreground">
                  <span>工程成果审阅画布（评审交互态 · 真实 DWG/PDF 渲染属 S9 范围）</span>
                  <span className="font-mono">{activeFile?.fileVersion}</span>
                </div>

                {/* Stylized Dam Cross-Section Vector Schematic for Review Context */}
                <svg
                  viewBox="0 0 600 220"
                  className="my-4 h-48 w-full text-foreground/80"
                  aria-label="重力坝典型剖面审阅示意"
                >
                  <line x1="20" y1="185" x2="580" y2="185" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 4" opacity="0.45" />
                  <polygon
                    points="140,185 170,100 190,32 230,32 395,185"
                    fill="hsl(var(--primary) / 0.12)"
                    stroke="hsl(var(--primary))"
                    strokeWidth="2"
                  />
                  <rect x="200" y="142" width="22" height="28" rx="6" fill="hsl(var(--background))" stroke="currentColor" strokeWidth="1.5" />
                  <line x1="211" y1="170" x2="211" y2="212" stroke="#0ea5e9" strokeWidth="2" strokeDasharray="3 3" />
                  <line x1="238" y1="170" x2="238" y2="205" stroke="#10b981" strokeWidth="1.5" strokeDasharray="2 3" />
                  <text x="175" y="24" fontSize="11" fill="currentColor">EL. 248.50m 坝顶</text>
                  <text x="35" y="178" fontSize="11" fill="currentColor">EL. 180.00m 建基面</text>
                  <text x="250" y="206" fontSize="10" fill="currentColor">防渗帷幕 + 排水幕</text>
                </svg>

                <p className="rounded-lg border border-border bg-card/90 p-3 text-xs leading-relaxed text-foreground">
                  {activeSection?.content}
                </p>

                {/* Interactive Annotation Pins synced with Right Inspector */}
                {activeSection?.markers.map((m) => {
                  const active = selectedOpinionId === m.opinionId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedOpinionId(m.opinionId)}
                      style={{ left: `${m.xPct}%`, top: `${m.yPct}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-bold shadow-md transition-transform ${
                        active
                          ? 'scale-115 border-white bg-primary text-primary-foreground ring-4 ring-primary/25'
                          : 'border-amber-600 bg-amber-500 text-white hover:scale-110'
                      }`}
                    >
                      {m.code}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </StudioLayout>
  );
};
