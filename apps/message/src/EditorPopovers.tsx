import React from 'react';
import type { BusinessResourceRef } from '@swhi/system-contracts';
import { Avatar, AvatarFallback, cn } from '@swhi/system-ui';
import { CornerDownLeft, PanelRight, X } from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import { formatResourceLabel, getAvatarToneClass, getMonogram } from './chat-format';
import { computeFloatingCoords, type ActiveMessagePopover, type AnchorBox } from './popover-types';

export interface EditorPopoversProps {
  activePopover: ActiveMessagePopover;
  candidates: ConversationMemberItem[];
  pickIndex: number;
  onHoverIndex: (idx: number) => void;
  onChooseMember: (member: ConversationMemberItem) => void;
  onInspectResource?: (resource: BusinessResourceRef, anchor: AnchorBox) => void;
  onRemoveToken: (el: HTMLElement) => void;
  onClosePopover: () => void;
}

export function EditorPopovers({
  activePopover,
  candidates,
  pickIndex,
  onHoverIndex,
  onChooseMember,
  onInspectResource,
  onRemoveToken,
  onClosePopover,
}: EditorPopoversProps) {
  const mentionOpen = activePopover?.kind === 'mention';
  const editingToken = activePopover?.kind === 'tokenMenu' ? activePopover : null;

  const panel = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState(0);
  React.useLayoutEffect(() => {
    setHeight(panel.current?.offsetHeight ?? 0);
  }, [activePopover, candidates.length]);
  React.useLayoutEffect(() => {
    if (mentionOpen) {
      panel.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [mentionOpen, pickIndex, candidates]);

  const mentionPos = mentionOpen
    ? computeFloatingCoords(activePopover.anchor, 304, height || 272, { preferAbove: true })
    : null;

  const tokenMenuPos = editingToken
    ? computeFloatingCoords(editingToken.anchor, 224, height || 132, { preferAbove: true })
    : null;

  return (
    <>
      {mentionOpen && mentionPos ? (
        <div
          role="listbox"
          aria-label="选择会话成员"
          data-message-popover="mention"
          ref={panel}
          style={{ position: 'fixed', left: mentionPos.left, top: mentionPos.top }}
          className="msg-anim-rise z-50 w-76 overflow-hidden rounded-2xl border border-border bg-popover/95 p-1.5 shadow-float backdrop-blur-xl"
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 text-caption text-muted-foreground">
            <span className="font-semibold text-foreground">会话成员</span>
            <span>↑↓ 选择 · ↵ 确认</span>
          </div>
          <div className="max-h-56 overflow-y-auto">
            {candidates.length === 0 ? (
              <div className="py-5 text-center text-supporting text-muted-foreground">
                没有匹配的会话成员
              </div>
            ) : (
              candidates.map((m, i) => {
                const active = i === pickIndex;
                return (
                  <button
                    key={m.userId}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => onHoverIndex(i)}
                    onClick={() => onChooseMember(m)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                      active ? 'bg-primary/12 text-primary dark:text-blue-200' : 'text-foreground hover:bg-muted/70'
                    )}
                  >
                    <Avatar className="size-7 shrink-0">
                      <AvatarFallback
                        className={cn(
                          'text-caption font-semibold whitespace-nowrap',
                          getAvatarToneClass(m.userId)
                        )}
                      >
                        {getMonogram(m.displayName)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate text-control font-medium">{m.displayName}</span>
                    {m.subtitle ? (
                      <span className="ml-auto truncate text-caption text-muted-foreground">
                        {m.subtitle}
                      </span>
                    ) : null}
                    {active ? <CornerDownLeft className="size-3.5 shrink-0" /> : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {editingToken && tokenMenuPos ? (
        <div
          data-message-popover="tokenMenu"
          ref={panel}
          style={{ position: 'fixed', left: tokenMenuPos.left, top: tokenMenuPos.top }}
          className="msg-anim-rise z-50 w-56 rounded-2xl border border-border bg-popover/95 p-1.5 shadow-float backdrop-blur-xl"
        >
          <div className="truncate px-2.5 py-1.5 text-supporting font-semibold text-foreground">
            {formatResourceLabel(editingToken.resource)}
          </div>
          {onInspectResource ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const { resource, anchor } = editingToken;
                onClosePopover();
                onInspectResource(resource, anchor);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-foreground hover:bg-muted"
            >
              <PanelRight className="size-3.5 text-muted-foreground" />
              <span>查看详情</span>
            </button>
          ) : null}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onRemoveToken(editingToken.el)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-destructive hover:bg-muted"
          >
            <X className="size-3.5" />
            <span>移除此引用</span>
          </button>
        </div>
      ) : null}
    </>
  );
}
