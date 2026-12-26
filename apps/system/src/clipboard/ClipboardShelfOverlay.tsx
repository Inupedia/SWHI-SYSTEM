import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import type { ClipboardPinboard } from '@swhi/system-contracts';
import {
  REDUCED_OPACITY_TRANSITION,
  SPRING_DRAWER,
  ScrollArea,
  ScrollBar,
  messageOf,
  motionTransitions,
  notify,
  useConfirm,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useShellPanelDismiss, useShellPanelFocus } from '../desktop/useShellPanelFocus';
import { ClipboardCard } from './ClipboardCard';
import { ClipboardPreviewDialog } from './ClipboardPreviewDialog';
import {
  ClipboardShelfEmptyState,
  ClipboardShelfFooter,
  ClipboardShelfHeader,
  type ClipboardKindFilter,
} from './ClipboardShelfHeader';
import { PinboardManageDialog } from './PinboardManageDialog';
import {
  buildHistoryDisplayCards,
  buildPinboardDisplayCards,
  type ClipboardDisplayCard,
} from './clipboard-presentation';
import {
  clearCapturedClipboardOrigin,
  deliverClipboardSelection,
} from './clipboard-target-registry';
import { useClipboard, useClipboardSnapshot } from './useClipboard';
import { useClipboardShelfHotkeys } from './useClipboardShelfHotkeys';

export const ClipboardShelfOverlay: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const clipboard = useClipboard();
  const confirm = useConfirm();

  const rawOpen = useSystemSelector((s) => s.activeOverlay === 'clipboard');
  const catalog = useSystemSelector((s) => s.catalog);
  const sessionStatus = useWorkspaceSnapshot((s) => s.session?.status ?? null);
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;

  const open = rawOpen && sessionStatus === 'authenticated';
  const history = useClipboardSnapshot((s) => s.history);
  const pinboards = useClipboardSnapshot((s) => s.pinboards);
  const pins = useClipboardSnapshot((s) => s.pins);
  const pinsError = useClipboardSnapshot((s) => s.pinsError);

  const [activeBoardId, setActiveBoardId] = useState<'history' | string>('history');
  const [kindFilter, setKindFilter] = useState<ClipboardKindFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [previewItem, setPreviewItem] = useState<ClipboardDisplayCard | null>(null);
  const [boardDialog, setBoardDialog] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    board: ClipboardPinboard | null;
  }>({ open: false, mode: 'create', board: null });
  const [syncingOs, setSyncingOs] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const panelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const cardStripRef = useRef<HTMLDivElement>(null);

  const closeShelf = useCallback(() => {
    clearCapturedClipboardOrigin();
    core.setOverlay('none');
  }, [core]);

  useShellPanelFocus(open, panelRef);
  useShellPanelDismiss(open, panelRef, closeShelf, {
    ignoreModalDialogs: true,
    disableEscape: true,
  });

  useEffect(() => {
    if (!open) {
      setPreviewItem(null);
      setBoardDialog((prev) => (prev.open ? { ...prev, open: false } : prev));
      return;
    }
    setNowMs(Date.now());
    const tick = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(tick);
  }, [open]);

  useEffect(() => {
    if (
      activeBoardId !== 'history' &&
      !pinboards.some((board) => board.id === activeBoardId)
    ) {
      setActiveBoardId('history');
    }
  }, [activeBoardId, pinboards]);

  const activePinboard = useMemo(
    () =>
      activeBoardId === 'history'
        ? null
        : (pinboards.find((b) => b.id === activeBoardId) ?? null),
    [activeBoardId, pinboards]
  );

  const baseCards = useMemo(
    () =>
      activeBoardId === 'history'
        ? buildHistoryDisplayCards(history, pins, catalog)
        : buildPinboardDisplayCards(pins, activeBoardId, catalog),
    [activeBoardId, history, pins, catalog]
  );

  const visibleCards = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return baseCards.filter((card) => {
      if (kindFilter !== 'all' && card.classified.kind !== kindFilter) {
        return false;
      }
      if (tokens.length === 0) return true;
      const haystack = [
        card.title ?? '',
        card.sourceLabel,
        card.classified.previewText,
        card.contentText.slice(0, 4000),
      ]
        .join('\n')
        .toLowerCase();
      return tokens.every((tk) => haystack.includes(tk));
    });
  }, [baseCards, kindFilter, query]);

  useEffect(() => {
    setSelectedIndex((prev) =>
      visibleCards.length === 0 ? 0 : Math.min(prev, visibleCards.length - 1)
    );
  }, [visibleCards.length, activeBoardId, kindFilter, query]);

  useEffect(() => {
    if (!open || !cardStripRef.current) return;
    const node = cardStripRef.current.querySelector<HTMLElement>(
      `[data-testid="clipboard-card-${selectedIndex}"]`
    );
    node?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [open, selectedIndex]);

  const handleActivatePaste = useCallback(
    async (card: ClipboardDisplayCard) => {
      setPreviewItem(null);
      const outcome = await deliverClipboardSelection({
        text: card.contentText,
        contentKind: card.classified.kind,
        core,
        runtime: workspace.runtime,
      });
      if (outcome === 'copied-only') {
        notify.success('已复制到剪贴板，可按 ⌘V / Ctrl+V 粘贴');
      } else {
        notify.success('已粘贴至当前焦点');
      }
    },
    [core, workspace.runtime]
  );

  const handleCopyOnly = useCallback(
    async (card: ClipboardDisplayCard) => {
      try {
        await workspace.runtime.clipboard.writeText(card.contentText);
        notify.success('已复制到系统剪贴板');
      } catch {
        notify.error('写入系统剪贴板失败');
      }
    },
    [workspace.runtime.clipboard]
  );

  const handlePinToBoard = useCallback(
    async (card: ClipboardDisplayCard, targetPinboardId?: string) => {
      try {
        const res = await clipboard.pinItem({
          contentText: card.contentText,
          pinboardId:
            targetPinboardId ??
            (activePinboard ? activePinboard.id : pinboards[0]?.id),
          sourceAppId: card.sourceAppId,
          sourceLabel: card.sourceLabel,
        });
        notify.success(`已固定到「${res.pinboard.name}」`);
      } catch (err) {
        notify.error(messageOf(err, '固定片段失败'));
      }
    },
    [clipboard, activePinboard, pinboards]
  );

  const handleUnpin = useCallback(
    async (card: ClipboardDisplayCard) => {
      if (!card.pinId) return;
      try {
        await clipboard.unpinItem(card.pinId);
        notify.success('已从固定板移除');
      } catch (err) {
        notify.error(messageOf(err, '移除固定项失败'));
      }
    },
    [clipboard]
  );

  const handleSyncOsClipboard = useCallback(async () => {
    setSyncingOs(true);
    try {
      const res = await clipboard.syncFromSystemClipboard();
      if (!res.ok) {
        notify.error(res.message);
      } else {
        notify.success(res.added ? '已同步系统剪贴板最新内容' : '当前内容已在历史首位');
        setActiveBoardId('history');
        setSelectedIndex(0);
      }
    } finally {
      setSyncingOs(false);
    }
  }, [clipboard]);

  const handleClearHistory = useCallback(async () => {
    const ok = await confirm({
      title: '清空剪贴板历史？',
      description: '仅清空本次登录会话的临时剪贴记录，已保存到固定板的内容不受影响。',
      confirmLabel: '清空历史',
      cancelLabel: '取消',
      tone: 'danger',
    });
    if (!ok) return;
    clipboard.clearHistory();
    notify.success('已清空剪贴板历史');
  }, [confirm, clipboard]);

  const handleDeleteActiveBoard = useCallback(async () => {
    if (!activePinboard) return;
    const ok = await confirm({
      title: `删除固定板「${activePinboard.name}」？`,
      description: '该固定板内的所有固定片段将一并永久移除，此操作无法撤销。',
      confirmLabel: '删除固定板',
      cancelLabel: '取消',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await clipboard.deletePinboard(activePinboard.id);
      setActiveBoardId('history');
      notify.success(`已删除固定板「${activePinboard.name}」`);
    } catch (err) {
      notify.error(messageOf(err, '删除固定板失败'));
    }
  }, [activePinboard, confirm, clipboard]);

  const handlePreviewFileRef = useCallback(
    (resourceId: string, versionId?: string | null) => {
      setPreviewItem(null);
      closeShelf();
      workspace.filesIntentRouter.openReference('preview', {
        v: 1,
        resourceId,
        revision: versionId ? { mode: 'pinned', versionId } : { mode: 'latest' },
      });
    },
    [closeShelf, workspace.filesIntentRouter]
  );

  useClipboardShelfHotkeys({
    open,
    blockedByModal: Boolean(previewItem) || boardDialog.open,
    query,
    visibleCards,
    selectedIndex,
    searchInputRef,
    setQuery,
    setSelectedIndex,
    setPreviewItem,
    onCloseShelf: closeShelf,
    onActivatePaste: (card) => void handleActivatePaste(card),
  });

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.section
            ref={panelRef}
            id="clipboard-shelf-overlay"
            role="dialog"
            aria-modal="false"
            aria-label="系统粘贴板"
            tabIndex={-1}
            data-testid="clipboard-shelf-overlay"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 44, scale: 0.99 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : SPRING_DRAWER,
            }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                : { opacity: 0, y: 36, scale: 0.99, transition: motionTransitions.dismiss }
            }
            className="swhi-glass-regular fixed inset-x-3 bottom-3 z-[var(--z-panel)] mx-auto flex max-w-[1440px] flex-col overflow-hidden rounded-2xl text-foreground outline-none"
          >
            <ClipboardShelfHeader
              activeBoardId={activeBoardId}
              activePinboard={activePinboard}
              historyCount={history.length}
              pinboards={pinboards}
              pins={pins}
              kindFilter={kindFilter}
              query={query}
              syncingOs={syncingOs}
              searchInputRef={searchInputRef}
              onSelectBoard={setActiveBoardId}
              onKindFilterChange={setKindFilter}
              onQueryChange={setQuery}
              onOpenCreateBoard={() =>
                setBoardDialog({ open: true, mode: 'create', board: null })
              }
              onOpenEditBoard={(board) =>
                setBoardDialog({ open: true, mode: 'edit', board })
              }
              onDeleteActiveBoard={() => void handleDeleteActiveBoard()}
              onSyncOsClipboard={() => void handleSyncOsClipboard()}
              onClearHistory={() => void handleClearHistory()}
              onClose={closeShelf}
            />

            {visibleCards.length > 0 ? (
              <ScrollArea className="w-full whitespace-nowrap">
                <div
                  ref={cardStripRef}
                  role="listbox"
                  aria-label={activePinboard ? `固定板 ${activePinboard.name}` : '剪贴板历史记录'}
                  className="flex items-stretch gap-3 px-4 py-3.5"
                >
                  {visibleCards.map((card, idx) => (
                    <ClipboardCard
                      key={card.key}
                      item={card}
                      index={idx}
                      selected={idx === selectedIndex}
                      nowMs={nowMs}
                      timezone={timezone}
                      pinboards={pinboards}
                      onSelect={() => setSelectedIndex(idx)}
                      onActivatePaste={() => void handleActivatePaste(card)}
                      onCopyOnly={() => void handleCopyOnly(card)}
                      onPreview={() => setPreviewItem(card)}
                      onPinToBoard={(boardId) => void handlePinToBoard(card, boardId)}
                      onUnpin={() => void handleUnpin(card)}
                      onRemoveHistory={() => {
                        if (card.historyId) clipboard.removeHistoryItem(card.historyId);
                      }}
                      onOpenExternalLink={(href) =>
                        window.open(href, '_blank', 'noopener,noreferrer')
                      }
                      onPreviewFileRef={handlePreviewFileRef}
                    />
                  ))}
                </div>
                <ScrollBar orientation="horizontal" />
              </ScrollArea>
            ) : (
              <ClipboardShelfEmptyState
                hasActiveFilter={Boolean(query.trim()) || kindFilter !== 'all'}
                activePinboard={activePinboard}
                isHistoryTab={activeBoardId === 'history'}
                syncingOs={syncingOs}
                onResetFilter={() => {
                  setQuery('');
                  setKindFilter('all');
                }}
                onSyncOsClipboard={() => void handleSyncOsClipboard()}
              />
            )}

            <ClipboardShelfFooter activePinboard={activePinboard} pinsError={pinsError} />
          </motion.section>
        )}
      </AnimatePresence>

      <ClipboardPreviewDialog
        item={previewItem}
        open={Boolean(previewItem)}
        onOpenChange={(next) => {
          if (!next) setPreviewItem(null);
        }}
        onPaste={(card) => void handleActivatePaste(card)}
        onCopyOnly={(card) => void handleCopyOnly(card)}
        onTogglePin={(card) => {
          if (card.isPinned) void handleUnpin(card);
          else void handlePinToBoard(card);
          setPreviewItem(null);
        }}
        onOpenExternalLink={(href) => window.open(href, '_blank', 'noopener,noreferrer')}
        onPreviewFileRef={handlePreviewFileRef}
      />

      <PinboardManageDialog
        open={boardDialog.open}
        mode={boardDialog.mode}
        initialBoard={boardDialog.board}
        onOpenChange={(nextOpen) =>
          setBoardDialog((prev) => ({ ...prev, open: nextOpen }))
        }
        onSubmit={async ({ name, color }) => {
          if (boardDialog.mode === 'create') {
            const created = await clipboard.createPinboard({ name, color });
            setActiveBoardId(created.id);
            notify.success(`已创建固定板「${created.name}」`);
          } else if (boardDialog.board) {
            const updated = await clipboard.updatePinboard(boardDialog.board.id, {
              name,
              color,
            });
            notify.success(`已更新固定板「${updated.name}」`);
          }
        }}
      />
    </>
  );
};
