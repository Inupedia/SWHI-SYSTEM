import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  isSameAvatarSpec,
  WATERLINE_PORTRAITS,
  type BotAvatarSpec,
  type UserAvatarSpec,
  type WaterlineAvatarSpec,
} from '@swhi/system-contracts';
import {
  BOT_BACK_HAIR_OPTIONS,
  BOT_FRONT_HAIR_OPTIONS,
  BOT_HEADWEAR_OPTIONS,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FeedbackModal,
  generateRandomBotAvatar,
  IconButton,
  ScrollArea,
  SegmentedControl,
  UserAvatar,
  type BotAvatarActionTrigger,
  type BotAvatarExpression,
} from '@swhi/system-ui';
import { Redo2, RotateCcw, Shuffle, Undo2 } from '@swhi/system-ui/icons';
import {
  createInitialAvatarEditorState,
  pushAvatarDraft,
  redoAvatarDraft,
  switchAvatarMode,
  undoAvatarDraft,
  updateBotField,
} from './avatar-editor-state';
import {
  AvatarStudioGrids,
  type AvatarStudioTab,
  type AvatarStyleFilter,
} from './AvatarStudioGrids';

const portraitNames: Record<WaterlineAvatarSpec['portrait'], string> = {
  current: '清流', spring: '探源', summit: '远峰', sunset: '晚霞',
  survey: '踏川', iris: '紫汀', forest: '青林', tide: '听潮',
};

const MODE_OPTIONS = [
  { value: 'bot' as const, label: '2.5D 形象' },
  { value: 'waterline' as const, label: '水脉系列' },
  { value: 'monogram' as const, label: '姓名头像' },
];

const STUDIO_TAB_OPTIONS: ReadonlyArray<{ value: AvatarStudioTab; label: string }> = [
  { value: 'presets', label: '精选' },
  { value: 'hair', label: '发型' },
  { value: 'face', label: '面容' },
  { value: 'accessories', label: '头饰与配饰' },
];

export interface AvatarEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  displayName: string;
  userSeed: string;
  currentAvatar: UserAvatarSpec | null | undefined;
  onSave: (avatar: UserAvatarSpec) => Promise<void>;
}

function findLabel<T extends string>(
  items: readonly { id: T; label: string }[],
  id: T
): string {
  return items.find((item) => item.id === id)?.label ?? id;
}

export const AvatarEditorDialog: React.FC<AvatarEditorDialogProps> = ({
  open,
  onOpenChange,
  displayName,
  userSeed,
  currentAvatar,
  onSave,
}) => {
  const [history, setHistory] = useState(() => createInitialAvatarEditorState(currentAvatar));
  const [studioTab, setStudioTab] = useState<AvatarStudioTab>('presets');
  const [styleFilter, setStyleFilter] = useState<AvatarStyleFilter>('all');
  const [previewExpression, setPreviewExpression] = useState<BotAvatarExpression>('neutral');
  const [previewAction, setPreviewAction] = useState<BotAvatarActionTrigger | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wasOpen = React.useRef(false);
  useEffect(() => {
    const opening = open && !wasOpen.current;
    wasOpen.current = open;
    if (opening) {
      setHistory(createInitialAvatarEditorState(currentAvatar));
      setStudioTab(currentAvatar?.kind === 'bot' ? 'hair' : 'presets');
      setStyleFilter('all');
      setPreviewExpression('neutral');
      setPreviewAction(null);
      setError(null);
      setSaving(false);
    }
  }, [open, currentAvatar]);

  const draft = history.present;
  const activeBot: BotAvatarSpec = draft.kind === 'bot' ? draft : history.lastBot;
  const dirty = !isSameAvatarSpec(draft, currentAvatar);
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoAvatarDraft(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoAvatarDraft(prev));
  }, []);

  const handleRandomize = useCallback(() => {
    setHistory((prev) => {
      if (prev.present.kind === 'waterline') {
        const current = WATERLINE_PORTRAITS.indexOf(prev.present.portrait);
        const count = WATERLINE_PORTRAITS.length;
        const index = (current + 1 + Math.floor(Math.random() * (count - 1))) % count;
        return pushAvatarDraft(prev, { ...prev.present, portrait: WATERLINE_PORTRAITS[index]! });
      }
      const seedSpec = prev.present.kind === 'bot' ? prev.present : prev.lastBot;
      return pushAvatarDraft(prev, generateRandomBotAvatar(seedSpec, styleFilter));
    });
  }, [styleFilter]);

  const handleReset = useCallback(() => {
    const saved: UserAvatarSpec = currentAvatar ?? { kind: 'monogram' };
    setHistory((prev) => pushAvatarDraft(prev, saved));
  }, [currentAvatar]);

  useEffect(() => {
    if (!open || saving) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, handleUndo, handleRedo]);

  const summaryText = useMemo(() => {
    if (draft.kind === 'waterline') return `水脉 · ${portraitNames[draft.portrait]}`;
    if (draft.kind === 'monogram') return '姓名缩写 · 自动配色';
    const parts = [
      findLabel(BOT_BACK_HAIR_OPTIONS, draft.backHair),
      findLabel(BOT_FRONT_HAIR_OPTIONS, draft.frontHair),
    ];
    if (draft.headwear !== 'none') {
      parts.push(findLabel(BOT_HEADWEAR_OPTIONS, draft.headwear));
    }
    return parts.join(' · ');
  }, [draft]);

  const triggerAction = useCallback((name: 'nod' | 'shake') => {
    setPreviewAction((prev) => ({ name, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const handleSubmit = async () => {
    if (saving || !dirty) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存头像失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent
        scrollable={false}
        data-testid="avatar-editor-dialog"
        className="flex max-h-[88dvh] w-[min(94vw,52rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:p-0"
      >
        <DialogHeader className="flex shrink-0 flex-col items-center justify-between gap-2 border-b border-border/80 bg-card px-5 py-3.5 pr-14 text-left sm:flex-row sm:gap-4">
          <div className="min-w-0">
            <DialogTitle className="text-detail-title font-semibold text-foreground">
              自定义头像
            </DialogTitle>
            <DialogDescription className="sr-only">
              搭配 2.5D 交互虚拟形象、挑选水脉系列或切换姓名头像，保存后自动同步至系统与全部已授权应用。
            </DialogDescription>
          </div>
          <SegmentedControl<UserAvatarSpec['kind']>
            size="sm"
            ariaLabel="头像模式"
            value={draft.kind}
            onValueChange={(mode) => !saving && setHistory((prev) => switchAvatarMode(prev, mode))}
            options={MODE_OPTIONS}
          />
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:h-[492px] md:flex-initial md:flex-row">
          <aside className="flex shrink-0 flex-col items-center justify-between gap-3 border-b border-border/80 bg-sidebar/80 px-5 py-4 md:w-[258px] md:border-b-0 md:border-r">
            <div className="flex flex-col items-center text-center">
              <div className="relative rounded-full bg-card p-1 shadow-float ring-1 ring-border/75">
                <UserAvatar
                  data-testid="avatar-editor-preview"
                  avatar={draft}
                  displayName={displayName}
                  seed={userSeed}
                  interactive={draft.kind === 'bot' ? 'page' : 'static'}
                  botExpression={previewExpression}
                  botAction={previewAction}
                  className="size-24 text-display md:size-36"
                />
              </div>
              <div className="mt-3 text-body font-semibold text-foreground">{displayName}</div>
              <div className="mt-0.5 max-w-[216px] truncate text-caption text-muted-foreground">
                {summaryText}
              </div>
              {draft.kind === 'bot' && (
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1">
                  {(
                    [
                      ['neutral', '默认'],
                      ['happy', '开心'],
                      ['shy', '闭眼'],
                    ] as const
                  ).map(([expr, text]) => (
                    <button
                      key={expr}
                      type="button"
                      onClick={() => setPreviewExpression(expr)}
                      className={`rounded-md px-2 py-0.5 text-caption transition-colors ${
                        previewExpression === expr
                          ? 'bg-primary/14 font-medium text-primary'
                          : 'bg-muted/70 text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {text}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => triggerAction('nod')}
                    className="rounded-md bg-muted/70 px-2 py-0.5 text-caption text-muted-foreground transition-colors hover:text-foreground"
                  >
                    点头
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerAction('shake')}
                    className="rounded-md bg-muted/70 px-2 py-0.5 text-caption text-muted-foreground transition-colors hover:text-foreground"
                  >
                    摇头
                  </button>
                </div>
              )}
            </div>

            <div className="hidden w-full rounded-xl border border-border/75 bg-card/85 px-3 py-2.5 md:block">
              <div className="mb-2 text-center text-caption text-muted-foreground">多尺寸效果</div>
              <div className="flex items-end justify-around gap-2">
                <div className="flex flex-col items-center gap-1">
                  <UserAvatar avatar={draft} displayName={displayName} seed={userSeed} size="lg" decorative />
                  <span className="text-caption text-muted-foreground">侧栏</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <UserAvatar avatar={draft} displayName={displayName} seed={userSeed} size="md" decorative />
                  <span className="text-caption text-muted-foreground">消息</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <UserAvatar
                    avatar={draft}
                    displayName={displayName}
                    seed={userSeed}
                    size="2xs"
                    presence="online"
                    decorative
                  />
                  <span className="text-caption text-muted-foreground">顶栏</span>
                </div>
              </div>
            </div>

            <div className="flex w-full items-center justify-between gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={draft.kind === 'monogram' || saving}
                onClick={handleRandomize}
                data-testid="avatar-randomize-btn"
                className="flex-1 gap-1.5"
              >
                <Shuffle size={14} aria-hidden="true" />
                <span>随机</span>
              </Button>
              <IconButton
                type="button"
                size="sm"
                variant="outline"
                aria-label="撤销（⌘Z）"
                tooltip="撤销（⌘Z）"
                disabled={!canUndo}
                onClick={handleUndo}
              >
                <Undo2 size={14} aria-hidden="true" />
              </IconButton>
              <IconButton
                type="button"
                size="sm"
                variant="outline"
                aria-label="重做（⇧⌘Z）"
                tooltip="重做（⇧⌘Z）"
                disabled={!canRedo}
                onClick={handleRedo}
              >
                <Redo2 size={14} aria-hidden="true" />
              </IconButton>
              <IconButton
                type="button"
                size="sm"
                variant="outline"
                aria-label="还原当前保存"
                tooltip="还原当前保存"
                disabled={!dirty}
                onClick={handleReset}
              >
                <RotateCcw size={14} aria-hidden="true" />
              </IconButton>
            </div>
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card @container/avatar">
            {draft.kind === 'waterline' ? (
              <ScrollArea className="min-h-0 flex-1">
                <div className="p-5">
                  <h3 className="text-section-title font-semibold">水脉系列</h3>
                  <p className="mt-1 text-supporting text-muted-foreground">
                    从勘测现场到设计室，选择你的形象。
                  </p>
                  <div className="mt-5 grid grid-cols-3 gap-2 @[27rem]/avatar:grid-cols-4 @[27rem]/avatar:gap-3">
                    {WATERLINE_PORTRAITS.map((portrait) => {
                      const spec = { ...draft, portrait };
                      return (
                        <button
                          type="button"
                          key={portrait}
                          aria-pressed={draft.portrait === portrait}
                          disabled={saving}
                          onClick={() => setHistory((prev) => pushAvatarDraft(prev, spec))}
                          className="flex flex-col items-center gap-2 rounded-xl border border-border px-1 py-2 text-control font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary @[27rem]/avatar:gap-3 @[27rem]/avatar:px-2 @[27rem]/avatar:py-4"
                        >
                          <UserAvatar avatar={spec} className="size-14 @[27rem]/avatar:size-20" decorative />
                          {portraitNames[portrait]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </ScrollArea>
            ) : draft.kind === 'bot' ? (
              <>
                <div className="shrink-0 border-b border-border/75 px-4 py-3">
                  <SegmentedControl<AvatarStudioTab>
                    size="sm"
                    fullWidth
                    ariaLabel="2.5D 形象部位分类"
                    value={studioTab}
                    onValueChange={setStudioTab}
                    options={STUDIO_TAB_OPTIONS}
                  />
                </div>

                <ScrollArea className="min-h-0 flex-1">
                  <div className="p-4 pr-5">
                    <AvatarStudioGrids
                      studioTab={studioTab}
                      styleFilter={styleFilter}
                      onStyleFilterChange={setStyleFilter}
                      draft={draft}
                      activeBot={activeBot}
                      onSelectPreset={(spec) => setHistory((prev) => pushAvatarDraft(prev, spec))}
                      onUpdateField={(key, value) =>
                        setHistory((prev) => updateBotField(prev, key, value))
                      }
                    />
                  </div>
                </ScrollArea>
              </>
            ) : (
              <div className="flex h-[348px] flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
                <UserAvatar
                  avatar={{ kind: 'monogram' }}
                  displayName={displayName}
                  seed={userSeed}
                  size="2xl"
                  decorative
                />
                <div className="max-w-sm space-y-1.5">
                  <div className="text-section-title font-semibold text-foreground">姓名缩写头像</div>
                  <p className="text-control text-muted-foreground">
                    依据当前姓名与账号自动生成稳定配色标识，保存后将替换当前形象并同步至所有应用。
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setHistory((prev) => switchAvatarMode(prev, 'bot'))}
                >
                  定制 2.5D 形象
                </Button>
              </div>
            )}
          </div>
        </div>

        <FeedbackModal
          open={Boolean(error)}
          resetKey={error}
          tone="error"
          title="保存头像失败"
          message={error ?? ''}
          onDismiss={() => setError(null)}
        />

        <DialogFooter className="mt-0 shrink-0 flex-row items-center justify-between gap-3 border-t border-border/80 bg-card px-5 py-3.5 pt-3.5 sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="truncate text-supporting text-muted-foreground">
              {dirty ? '保存后同步至各应用与登录页' : '当前无未保存修改'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || !dirty}
              data-testid="avatar-save-btn"
              onClick={() => void handleSubmit()}
            >
              {saving ? '正在保存…' : '保存头像'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
