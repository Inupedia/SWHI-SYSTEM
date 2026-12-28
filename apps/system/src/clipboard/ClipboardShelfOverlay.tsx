import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import type { ClipboardPinboard } from '@swhi/system-contracts';
import {
  REDUCED_OPACITY_TRANSITION,
  SPRING_DRAWER,
  ScrollArea,
  ScrollBar,
  cn,
  motionTransitions,
  notify,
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
  broadcastClipboardDragState,
  clearCapturedClipboardOrigin,
} from './clipboard-target-registry';
import { useClipboard, useClipboardSnapshot } from './useClipboard';
import { useClipboardShelfActions } from './useClipboardShelfActions';
import { useClipboardShelfHotkeys } from './useClipboardShelfHotkeys';

export const ClipboardShelfOverlay: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const clipboard = useClipboard();

  const rawOpen = useSystemSelector((s) => s.activeOverlay === 'clipboard');
  const catalog = useSystemSelector((s) => s.catalog);
  const sessionStatus = useWorkspaceSnapshot((s) => s.session?.status ?? null);
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;

  const open = rawOpen && sessionStatus === 'authenticated';
  const retentionDays = useClipboardSnapshot((s) => s.retentionDays);
  const savingSettings = useClipboardSnapshot((s) => s.savingSettings);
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
  const [draggingCard, setDraggingCard] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const panelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const cardStripRef = useRef<HTMLDivElement>(null);
  const dragRafRef = useRef<number | null>(null);
  const draggingCardRef = useRef(false);
  draggingCardRef.current = draggingCard;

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
      setDraggingCard(false);
      broadcastClipboardDragState({ active: false });
      setBoardDialog((prev) => (prev.open ? { ...prev, open: false } : prev));
      return;
    }
    setNowMs(Date.now());
    clipboard.pruneExpiredHistory();
    const tick = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (!draggingCardRef.current) {
        clipboard.pruneExpiredHistory(now);
      }
    }, 30_000);
    return () => window.clearInterval(tick);
  }, [open, clipboard]);

  useEffect(() => {
    if (!draggingCard) return;
    const finishDrag = () => {
      setDraggingCard(false);
      broadcastClipboardDragState({ active: false });
    };
    const onPointerMove = (e: PointerEvent) => {
      // Only reset when no mouse button is pressed (drag genuinely ended outside host frame).
      if ((e.buttons ?? 0) === 0) finishDrag();
    };
    window.addEventListener('dragend', finishDrag, { capture: true });
    window.addEventListener('drop', finishDrag, { capture: true });
    window.addEventListener('pointermove', onPointerMove, { capture: true });
    window.addEventListener('pointerdown', finishDrag, { capture: true });
    window.addEventListener('keydown', finishDrag, { capture: true });
    return () => {
      window.removeEventListener('dragend', finishDrag, { capture: true });
      window.removeEventListener('drop', finishDrag, { capture: true });
      window.removeEventListener('pointermove', onPointerMove, { capture: true });
      window.removeEventListener('pointerdown', finishDrag, { capture: true });
      window.removeEventListener('keydown', finishDrag, { capture: true });
    };
  }, [draggingCard]);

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

  const actions = useClipboardShelfActions({
    core,
    workspace,
    clipboard,
    activePinboard,
    pinboards,
    setActiveBoardId,
    setSelectedIndex,
    setPreviewItem,
    closeShelf,
  });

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
    onActivatePaste: (card) => void actions.handleActivatePaste(card),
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
            data-dragging={draggingCard ? 'true' : undefined}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 44, scale: 0.99 }}
            animate={{
              opacity: draggingCard ? 0.08 : 1,
              y: draggingCard ? 190 : 0,
              scale: 1,
              transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : SPRING_DRAWER,
            }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                : { opacity: 0, y: 36, scale: 0.99, transition: motionTransitions.dismiss }
            }
            className={cn(
              'swhi-glass-regular fixed inset-x-3 bottom-3 z-[var(--z-panel)] mx-auto flex max-w-[1440px] flex-col overflow-hidden rounded-2xl text-foreground outline-none',
              draggingCard && 'pointer-events-none'
            )}
          >
            <ClipboardShelfHeader
              activeBoardId={activeBoardId}
              activePinboard={activePinboard}
              historyCount={history.length}
              retentionDays={retentionDays}
              savingRetention={savingSettings}
              pinboards={pinboards}
              pins={pins}
              kindFilter={kindFilter}
              query={query}
              syncingOs={actions.syncingOs}
              searchInputRef={searchInputRef}
              onSelectBoard={setActiveBoardId}
              onKindFilterChange={setKindFilter}
              onQueryChange={setQuery}
              onRetentionChange={(days) => void actions.handleRetentionChange(days)}
              onOpenCreateBoard={() =>
                setBoardDialog({ open: true, mode: 'create', board: null })
              }
              onOpenEditBoard={(board) =>
                setBoardDialog({ open: true, mode: 'edit', board })
              }
              onDeleteActiveBoard={() => void actions.handleDeleteActiveBoard()}
              onSyncOsClipboard={() => void actions.handleSyncOsClipboard()}
              onClearHistory={() => void actions.handleClearHistory()}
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
                      onActivatePaste={() => void actions.handleActivatePaste(card)}
                      onCopyOnly={() => void actions.handleCopyOnly(card)}
                      onPreview={() => setPreviewItem(card)}
                      onPinToBoard={(boardId) => void actions.handlePinToBoard(card, boardId)}
                      onUnpin={() => void actions.handleUnpin(card)}
                      onRemoveHistory={() => {
                        if (card.historyId) clipboard.removeHistoryItem(card.historyId);
                      }}
                      onDragStartCard={() => {
                        broadcastClipboardDragState({
                          active: true,
                          kind: card.classified.kind,
                          previewText: card.classified.previewText.slice(0, 200) || '剪贴板内容',
                          text: card.contentText,
                        });
                        if (dragRafRef.current !== null) {
                          window.cancelAnimationFrame(dragRafRef.current);
                        }
                        dragRafRef.current = window.requestAnimationFrame(() => {
                          dragRafRef.current = null;
                          setDraggingCard(true);
                        });
                      }}
                      onDragEndCard={(dropEffect) => {
                        if (dragRafRef.current !== null) {
                          window.cancelAnimationFrame(dragRafRef.current);
                          dragRafRef.current = null;
                        }
                        setDraggingCard(false);
                        broadcastClipboardDragState({ active: false });
                        if (
                          dropEffect === 'copy' ||
                          dropEffect === 'move' ||
                          dropEffect === 'link'
                        ) {
                          closeShelf();
                        }
                      }}
                      onOpenExternalLink={(href) =>
                        window.open(href, '_blank', 'noopener,noreferrer')
                      }
                      onPreviewFileRef={actions.handlePreviewFileRef}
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
                syncingOs={actions.syncingOs}
                onResetFilter={() => {
                  setQuery('');
                  setKindFilter('all');
                }}
                onSyncOsClipboard={() => void actions.handleSyncOsClipboard()}
              />
            )}

            <ClipboardShelfFooter
              activePinboard={activePinboard}
              retentionDays={retentionDays}
              pinsError={pinsError}
            />
          </motion.section>
        )}
      </AnimatePresence>

      <ClipboardPreviewDialog
        item={previewItem}
        open={Boolean(previewItem)}
        onOpenChange={(next) => {
          if (!next) setPreviewItem(null);
        }}
        onPaste={(card) => void actions.handleActivatePaste(card)}
        onCopyOnly={(card) => void actions.handleCopyOnly(card)}
        onTogglePin={(card) => {
          if (card.isPinned) void actions.handleUnpin(card);
          else void actions.handlePinToBoard(card);
          setPreviewItem(null);
        }}
        onOpenExternalLink={(href) => window.open(href, '_blank', 'noopener,noreferrer')}
        onPreviewFileRef={actions.handlePreviewFileRef}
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
