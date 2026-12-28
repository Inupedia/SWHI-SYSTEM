import React from 'react';
import { createPortal } from 'react-dom';
import { MENTION_ALL_USER_ID, type BusinessResourceRef } from '@swhi/system-contracts';
import { Button, cn, ScrollArea, ToneBadge, UserAvatar } from '@swhi/system-ui';
import {
  AppWindow,
  Bot,
  Briefcase,
  Building2,
  CheckSquare,
  Code2,
  CornerDownLeft,
  ListTodo,
  PanelRight,
  Paperclip,
  Users,
  X,
} from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import { formatResourceLabel, getAvatarToneClass } from './chat-format';
import { computeFloatingCoords, type ActiveMessagePopover, type AnchorBox } from './popover-types';
import type { MentionCandidate } from './rich-editor-dom';
import type { SlashCommandDefinition, SlashCommandId } from './slash-commands';

function getSlashCommandTone(id: SlashCommandId): string {
  switch (id) {
    case 'code':
      return 'bg-muted text-foreground';
    case 'file':
      return 'bg-amber-500/14 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200';
    case 'task':
      return 'bg-emerald-500/14 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200';
    case 'project':
      return 'bg-indigo-500/14 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200';
    case 'app':
      return 'bg-orange-500/14 text-orange-700 dark:bg-orange-500/20 dark:text-orange-200';
    case 'todo':
    case 'todo-dialog':
    default:
      return 'bg-violet-500/14 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200';
  }
}

function renderSlashCommandIcon(id: SlashCommandId) {
  switch (id) {
    case 'code':
      return <Code2 className="size-3.5" />;
    case 'file':
      return <Paperclip className="size-3.5" />;
    case 'task':
      return <ListTodo className="size-3.5" />;
    case 'app':
      return <AppWindow className="size-3.5" />;
    case 'project':
      return <Briefcase className="size-3.5" />;
    case 'todo':
    case 'todo-dialog':
    default:
      return <CheckSquare className="size-3.5" />;
  }
}
import { UserProfileHoverCard } from './UserProfileHoverCard';
import { parseMemberProfileMeta } from './user-profile-meta';

export interface EditorPopoversProps {
  activePopover: ActiveMessagePopover;
  candidates: readonly MentionCandidate[];
  slashCommands?: readonly SlashCommandDefinition[];
  allMembers?: readonly ConversationMemberItem[];
  pickIndex: number;
  onHoverIndex: (idx: number) => void;
  onChooseCandidate: (candidate: MentionCandidate) => void;
  onChooseSlashCommand?: (cmd: SlashCommandDefinition) => void;
  onInspectResource?: (resource: BusinessResourceRef, anchor: AnchorBox) => void;
  onRemoveToken: (el: HTMLElement) => void;
  onClosePopover: () => void;
}

export function EditorPopovers({
  activePopover,
  candidates,
  slashCommands = [],
  allMembers = [],
  pickIndex,
  onHoverIndex,
  onChooseCandidate,
  onChooseSlashCommand,
  onInspectResource,
  onRemoveToken,
  onClosePopover,
}: EditorPopoversProps) {
  const mentionOpen = activePopover?.kind === 'mention';
  const slashOpen = activePopover?.kind === 'slash';
  const editingToken = activePopover?.kind === 'tokenMenu' ? activePopover : null;

  const panel = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState(0);
  React.useLayoutEffect(() => {
    setHeight(panel.current?.offsetHeight ?? 0);
  }, [activePopover, candidates.length, slashCommands.length]);
  React.useLayoutEffect(() => {
    if (mentionOpen || slashOpen) {
      panel.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [mentionOpen, slashOpen, pickIndex, candidates, slashCommands]);

  if (typeof document === 'undefined') return null;

  const mentionPos = mentionOpen
    ? computeFloatingCoords(activePopover.anchor, 320, height || 300, { preferAbove: true })
    : null;

  const slashPos = slashOpen
    ? computeFloatingCoords(activePopover.anchor, 340, height || 280, { preferAbove: true })
    : null;

  const tokenMenuPos = editingToken
    ? computeFloatingCoords(editingToken.anchor, 248, height || 156, { preferAbove: true })
    : null;

  const tokenMember =
    editingToken && editingToken.resource.type === 'user'
      ? allMembers.find((m) => m.userId === editingToken.resource.id)
      : undefined;
  const tokenMeta = tokenMember ? parseMemberProfileMeta(tokenMember) : null;
  const hasMemberCandidates = candidates.some((c) => c.kind === 'member');
  const hasAgentCandidates = candidates.some((c) => c.kind === 'agent');

  return createPortal(
    <>
      {mentionOpen && mentionPos ? (
        <div
          role="listbox"
          aria-label="选择会话成员或智能体"
          data-message-popover="mention"
          ref={panel}
          style={{ position: 'fixed', left: mentionPos.left, top: mentionPos.top }}
          className="macos-popover-glass msg-anim-rise z-[var(--z-popover)] w-80 overflow-hidden rounded-xl border border-border/80 bg-popover/95 p-1.5 shadow-float"
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 text-caption text-muted-foreground">
            <span className="font-semibold text-foreground">提及成员或智能体</span>
            <span>↑↓ 选择 · ↵ 确认</span>
          </div>
          <ScrollArea className="max-h-64">
            {candidates.length === 0 ? (
              <div className="py-5 text-center text-supporting text-muted-foreground">
                没有匹配的成员或智能体
              </div>
            ) : (
              <div className="space-y-0.5">
                {candidates.map((candidate, i) => {
                  const active = i === pickIndex;
                  const prevKind = i > 0 ? candidates[i - 1]?.kind : null;
                  const showSectionHeader =
                    prevKind !== candidate.kind &&
                    (candidate.kind === 'agent' || (hasMemberCandidates && hasAgentCandidates));

                  if (candidate.kind === 'agent') {
                    const { agent } = candidate;
                    return (
                      <React.Fragment key={`agent:${agent.slug}`}>
                        {showSectionHeader ? (
                          <div className="px-2.5 pt-1.5 pb-0.5 text-caption font-medium text-muted-foreground">
                            智能体
                          </div>
                        ) : null}
                        <button
                          type="button"
                          data-ui-surface="custom-trigger"
                          data-testid={`mention-candidate-agent-${agent.slug}`}
                          role="option"
                          aria-selected={active}
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => onHoverIndex(i)}
                          onClick={() => onChooseCandidate(candidate)}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors',
                            active
                              ? 'bg-primary/12 text-primary dark:text-blue-200'
                              : 'text-foreground hover:bg-muted/70'
                          )}
                        >
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-violet-500/14 text-violet-700 dark:bg-violet-500/24 dark:text-violet-200">
                            <Bot className="size-3.5" />
                          </span>
                          <span className="min-w-0 flex-1 truncate text-control font-medium">
                            {agent.name}
                          </span>
                          <ToneBadge tone="brand">{agent.roleLabel}</ToneBadge>
                          {active ? <CornerDownLeft className="size-3.5 shrink-0" /> : null}
                        </button>
                      </React.Fragment>
                    );
                  }

                  const m = candidate.member;
                  const isAll = m.userId === MENTION_ALL_USER_ID;
                  const meta = isAll ? null : parseMemberProfileMeta(m);
                  const rightLabel = isAll ? m.subtitle : meta?.leafDept;

                  const optionBtn = (
                    <button
                      key={m.userId}
                      type="button"
                      data-ui-surface="custom-trigger"
                      data-testid={`mention-candidate-${m.userId}`}
                      role="option"
                      aria-selected={active}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => onHoverIndex(i)}
                      onClick={() => onChooseCandidate(candidate)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors',
                        active
                          ? 'bg-primary/12 text-primary dark:text-blue-200'
                          : 'text-foreground hover:bg-muted/70'
                      )}
                    >
                      {isAll ? (
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
                          <Users className="size-3.5" />
                        </span>
                      ) : (
                        <UserAvatar
                          avatar={m.avatar}
                          displayName={m.displayName}
                          seed={m.userId || m.displayName}
                          size="sm"
                          toneClassName={getAvatarToneClass(m.userId)}
                          decorative
                        />
                      )}
                      <span
                        data-testid={`mention-candidate-name-${m.userId}`}
                        className="shrink-0 text-control font-medium"
                      >
                        {isAll ? '所有人' : m.displayName}
                      </span>
                      {rightLabel ? (
                        <span
                          data-testid={`mention-candidate-dept-${m.userId}`}
                          className="ml-auto min-w-0 truncate text-caption text-muted-foreground"
                        >
                          {rightLabel}
                        </span>
                      ) : null}
                      {active ? (
                        <CornerDownLeft
                          className={cn('size-3.5 shrink-0', !rightLabel && 'ml-auto')}
                        />
                      ) : null}
                    </button>
                  );

                  return (
                    <React.Fragment key={m.userId}>
                      {showSectionHeader ? (
                        <div className="px-2.5 pt-1 pb-0.5 text-caption font-medium text-muted-foreground">
                          会话成员
                        </div>
                      ) : null}
                      {isAll ? (
                        optionBtn
                      ) : (
                        <UserProfileHoverCard
                          userId={m.userId}
                          displayName={m.displayName}
                          avatar={m.avatar}
                          subtitle={m.subtitle}
                          departmentName={m.departmentName}
                          departmentPath={m.departmentPath}
                          username={m.username}
                          role={m.role}
                          readOnly
                          side="right"
                          align="start"
                        >
                          {optionBtn}
                        </UserProfileHoverCard>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </div>
      ) : null}

      {slashOpen && slashPos ? (
        <div
          role="listbox"
          aria-label="快捷斜杠指令"
          data-message-popover="slash"
          ref={panel}
          style={{ position: 'fixed', left: slashPos.left, top: slashPos.top }}
          className="macos-popover-glass msg-anim-rise z-[var(--z-popover)] w-[340px] overflow-hidden rounded-xl border border-border/80 bg-popover/95 p-1.5 shadow-float"
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 text-caption text-muted-foreground">
            <span className="font-semibold text-foreground">快捷指令</span>
            <span>↑↓ 选择 · ↵ 确认</span>
          </div>
          {slashCommands.length === 0 ? (
            <div className="py-5 text-center text-supporting text-muted-foreground">
              没有匹配的快捷指令
            </div>
          ) : (
            <ScrollArea className="max-h-64">
              <div className="space-y-0.5">
                {slashCommands.map((cmd, i) => {
                  const active = i === pickIndex;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      data-ui-surface="custom-trigger"
                      data-testid={`slash-command-${cmd.id}`}
                      role="option"
                      aria-selected={active}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => onHoverIndex(i)}
                      onClick={() => onChooseSlashCommand?.(cmd)}
                      className={cn(
                        'flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors',
                        active
                          ? 'bg-primary/12 text-primary dark:text-blue-200'
                          : 'text-foreground hover:bg-muted/70'
                      )}
                    >
                      <span className={cn('mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg', getSlashCommandTone(cmd.id))}>
                        {renderSlashCommandIcon(cmd.id)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-control font-semibold">{cmd.command}</span>
                          <span className="truncate text-caption text-muted-foreground">{cmd.usage}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-caption text-muted-foreground">
                          {cmd.description}
                        </span>
                      </span>
                      {active ? <CornerDownLeft className="mt-1 size-3.5 shrink-0" /> : null}
                    </button>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </div>
      ) : null}

      {editingToken && tokenMenuPos ? (
        <div
          data-message-popover="tokenMenu"
          ref={panel}
          style={{ position: 'fixed', left: tokenMenuPos.left, top: tokenMenuPos.top }}
          className="macos-popover-glass msg-anim-rise z-[var(--z-popover)] w-62 rounded-xl border border-border/80 bg-popover/95 p-2 shadow-float"
        >
          {tokenMember ? (
            <div className="mb-1.5 space-y-1.5 rounded-md bg-muted/45 p-2">
              <div className="flex items-center gap-2.5">
                <UserAvatar
                  avatar={tokenMember.avatar}
                  displayName={tokenMember.displayName}
                  seed={tokenMember.userId}
                  size="sm"
                  toneClassName={getAvatarToneClass(tokenMember.userId)}
                  decorative
                />
                <div className="min-w-0">
                  <p className="text-supporting font-semibold text-foreground [overflow-wrap:anywhere]">
                    {tokenMember.displayName}
                  </p>
                  {tokenMeta?.username ? (
                    <p className="font-mono text-caption text-muted-foreground">
                      @{tokenMeta.username}
                    </p>
                  ) : null}
                </div>
              </div>
              {tokenMeta?.fullDeptPath ? (
                <p className="flex items-start gap-1.5 text-caption text-muted-foreground [overflow-wrap:anywhere]">
                  <Building2 className="mt-0.5 size-3 shrink-0" />
                  <span>{tokenMeta.fullDeptPath}</span>
                </p>
              ) : null}
            </div>
          ) : editingToken.resource.type === 'agent' ? (
            <div className="mb-1.5 flex items-center gap-2.5 rounded-md bg-muted/45 p-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-violet-500/14 text-violet-700 dark:bg-violet-500/24 dark:text-violet-200">
                <Bot className="size-3.5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-supporting font-semibold text-foreground">
                  {editingToken.resource.label || editingToken.resource.id}
                </p>
                <p className="truncate font-mono text-caption text-muted-foreground">
                  @{editingToken.resource.id}
                </p>
              </div>
            </div>
          ) : (
            <div className="truncate px-2 py-1 text-supporting font-semibold text-foreground">
              {formatResourceLabel(editingToken.resource)}
            </div>
          )}

          {onInspectResource &&
          editingToken.resource.type !== 'user' &&
          editingToken.resource.type !== 'agent' &&
          editingToken.resource.id !== MENTION_ALL_USER_ID ? (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const { resource, anchor } = editingToken;
                onClosePopover();
                onInspectResource(resource, anchor);
              }}
              className="w-full justify-start gap-2"
            >
              <PanelRight className="size-3.5 text-muted-foreground" />
              <span>查看详情</span>
            </Button>
          ) : null}
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onRemoveToken(editingToken.el)}
            className="w-full justify-start gap-2 text-destructive hover:text-destructive"
          >
            <X className="size-3.5" />
            <span>移除此引用</span>
          </Button>
        </div>
      ) : null}
    </>,
    document.body
  );
}
