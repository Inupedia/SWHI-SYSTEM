import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  MENTION_ALL_USER_ID,
  type BusinessResourceRef,
  type MessageSegment,
} from '@swhi/system-contracts';
import { cn } from '@swhi/system-ui';
import type { ConversationMemberItem } from './api';
import { EditorPopovers } from './EditorPopovers';
import {
  toAnchorBox,
  type ActiveMessagePopover,
  type AnchorBox,
} from './popover-types';
import {
  buildDomNodesFromSegments,
  createEditorEndRange,
  filterMentionCandidates,
  findAdjacentTokenForDelete,
  getCaretAnchorBox,
  getEditorSelectionRange,
  insertPayloadIntoRange,
  matchAtRangeInEditor,
  readSegmentsFromDom,
  removeTokenNodeInEditor,
  type MentionMatch,
} from './rich-editor-dom';
import {
  filterSlashCommands,
  matchSlashRangeInEditor,
  type SlashCommandDefinition,
} from './slash-commands';

export interface RichMessageEditorHandle {
  focus: () => void;
  insertResource: (resource: BusinessResourceRef) => void;
  insertText: (text: string) => void;
  triggerAtMention: () => void;
  loadSegments: (segments: MessageSegment[]) => void;
}

export interface RichMessageEditorProps {
  disabled: boolean;
  placeholder: string;
  currentUserId: string | null;
  members: ConversationMemberItem[];
  canMentionAll?: boolean;
  disableSlashCommands?: boolean;
  activePopover: ActiveMessagePopover;
  onSetPopover: (next: ActiveMessagePopover) => void;
  onSegmentsChange: (segments: MessageSegment[]) => void;
  onSubmit: () => void;
  onOpenSlashTodoDialog?: () => void;
  onInspectResource?: (resource: BusinessResourceRef, anchor: AnchorBox) => void;
}

export const RichMessageEditor = forwardRef<RichMessageEditorHandle, RichMessageEditorProps>(
  function RichMessageEditor(
    {
      disabled,
      placeholder,
      currentUserId,
      members,
      canMentionAll = false,
      disableSlashCommands = false,
      activePopover,
      onSetPopover,
      onSegmentsChange,
      onSubmit,
      onOpenSlashTodoDialog,
      onInspectResource,
    },
    ref
  ) {
    const editorRef = useRef<HTMLDivElement>(null);
    const lastRangeRef = useRef<Range | null>(null);
    const composingRef = useRef(false);
    const armedTokenRef = useRef<HTMLElement | null>(null);
    const mentionMatchRef = useRef<MentionMatch | null>(null);
    const slashMatchRef = useRef<MentionMatch | null>(null);
    const activePopoverRef = useRef(activePopover);
    activePopoverRef.current = activePopover;

    const [mentionQuery, setMentionQuery] = useState('');
    const [slashQuery, setSlashQuery] = useState('');
    const [pickIndex, setPickIndex] = useState(0);

    const mentionOpen = activePopover?.kind === 'mention';
    const slashOpen = activePopover?.kind === 'slash';
    const editingToken = activePopover?.kind === 'tokenMenu' ? activePopover : null;

    const candidates = useMemo(
      () => filterMentionCandidates(members, currentUserId, canMentionAll, mentionQuery),
      [canMentionAll, currentUserId, members, mentionQuery]
    );
    const slashCommands = useMemo(() => filterSlashCommands(slashQuery), [slashQuery]);

    const disarmToken = useCallback(() => {
      if (armedTokenRef.current) {
        armedTokenRef.current.classList.remove('msg-token-armed');
        armedTokenRef.current = null;
      }
    }, []);

    const getEditorRange = useCallback(() => getEditorSelectionRange(editorRef.current), []);

    const selectRange = useCallback((r: Range) => {
      const ed = editorRef.current;
      const sel = window.getSelection();
      if (!ed || !sel) return;
      ed.focus({ preventScroll: true });
      sel.removeAllRanges();
      sel.addRange(r);
      lastRangeRef.current = r.cloneRange();
    }, []);

    const endRange = useCallback(() => createEditorEndRange(editorRef.current), []);

    const emitChange = useCallback(() => {
      const ed = editorRef.current;
      if (!ed) return;
      if (!ed.textContent && ed.children.length === 1 && ed.firstChild?.nodeName === 'BR') {
        ed.replaceChildren();
      }
      onSegmentsChange(readSegmentsFromDom(ed));
    }, [onSegmentsChange]);

    const refreshMentionState = useCallback(() => {
      const ed = editorRef.current;
      if (!ed || composingRef.current) return;
      const r = getEditorRange();
      const matched = matchAtRangeInEditor(ed, r);
      if (matched) {
        slashMatchRef.current = null;
        mentionMatchRef.current = matched;
        setMentionQuery(matched.query);
        setPickIndex(0);
        onSetPopover({ kind: 'mention', anchor: getCaretAnchorBox(ed, matched.range) });
        return;
      }
      mentionMatchRef.current = null;
      const slashMatched = disableSlashCommands ? null : matchSlashRangeInEditor(ed, r);
      if (slashMatched) {
        slashMatchRef.current = slashMatched;
        setSlashQuery(slashMatched.query);
        setPickIndex(0);
        onSetPopover({ kind: 'slash', anchor: getCaretAnchorBox(ed, slashMatched.range) });
        return;
      }
      slashMatchRef.current = null;
      if (
        activePopoverRef.current?.kind === 'mention' ||
        activePopoverRef.current?.kind === 'slash'
      ) {
        onSetPopover(null);
      }
    }, [disableSlashCommands, getEditorRange, onSetPopover]);

    const removeTokenEl = useCallback(
      (tokenEl: HTMLElement) => {
        const ed = editorRef.current;
        if (!ed) return;
        const before = removeTokenNodeInEditor(ed, tokenEl);
        if (!before) return;
        disarmToken();
        if (activePopoverRef.current?.kind === 'tokenMenu') onSetPopover(null);
        selectRange(before);
        emitChange();
      },
      [disarmToken, emitChange, onSetPopover, selectRange]
    );

    const insertNodeAtRange = useCallback(
      (payload: string | BusinessResourceRef, overrideRange?: Range | null) => {
        const ed = editorRef.current;
        if (!ed) return;
        if (armedTokenRef.current && ed.contains(armedTokenRef.current)) {
          removeTokenEl(armedTokenRef.current);
        } else {
          disarmToken();
        }
        if (activePopoverRef.current?.kind === 'tokenMenu') onSetPopover(null);
        const r =
          overrideRange ??
          getEditorRange() ??
          (lastRangeRef.current && ed.contains(lastRangeRef.current.commonAncestorContainer)
            ? lastRangeRef.current
            : endRange());
        if (!r) return;
        insertPayloadIntoRange(r, payload, currentUserId);
        selectRange(r);
        ed.normalize();
        emitChange();
      },
      [currentUserId, disarmToken, emitChange, endRange, getEditorRange, onSetPopover, removeTokenEl, selectRange]
    );

    const chooseMember = useCallback(
      (member: ConversationMemberItem) => {
        const range = mentionMatchRef.current?.range ?? null;
        mentionMatchRef.current = null;
        onSetPopover(null);
        const isAll = member.userId === MENTION_ALL_USER_ID;
        insertNodeAtRange(
          {
            v: 1,
            type: 'user',
            id: member.userId,
            provider: isAll ? 'system.message' : 'system.platform',
            label: member.displayName,
          },
          range
        );
      },
      [insertNodeAtRange, onSetPopover]
    );

    const chooseSlashCommand = useCallback(
      (cmd: SlashCommandDefinition) => {
        const range = slashMatchRef.current?.range ?? null;
        slashMatchRef.current = null;
        onSetPopover(null);
        if (cmd.id === 'todo-dialog') {
          if (range) insertNodeAtRange('', range);
          onOpenSlashTodoDialog?.();
          return;
        }
        insertNodeAtRange('/todo ', range);
      },
      [insertNodeAtRange, onOpenSlashTodoDialog, onSetPopover]
    );

    useImperativeHandle(
      ref,
      () => ({
        focus() {
          const ed = editorRef.current;
          if (!ed) return;
          const r =
            lastRangeRef.current && ed.contains(lastRangeRef.current.commonAncestorContainer)
              ? lastRangeRef.current
              : endRange();
          if (r) selectRange(r);
        },
        insertResource: (resource) => insertNodeAtRange(resource),
        insertText: (text) => insertNodeAtRange(text),
        triggerAtMention() {
          const ed = editorRef.current;
          if (!ed) return;
          const r = getEditorRange() ?? lastRangeRef.current ?? endRange();
          if (r) selectRange(r);
          if (!matchAtRangeInEditor(ed, getEditorRange())) {
            const cur = getEditorRange();
            const before =
              cur?.startContainer.nodeType === Node.TEXT_NODE
                ? (cur.startContainer.textContent ?? '').slice(0, cur.startOffset)
                : '';
            insertNodeAtRange(/[a-z0-9._%+@-]$/i.test(before) ? ' @' : '@');
          }
          refreshMentionState();
        },
        loadSegments(segments) {
          const ed = editorRef.current;
          if (!ed) return;
          disarmToken();
          if (
            activePopoverRef.current?.kind === 'mention' ||
            activePopoverRef.current?.kind === 'slash' ||
            activePopoverRef.current?.kind === 'tokenMenu'
          ) {
            onSetPopover(null);
          }
          lastRangeRef.current = null;
          mentionMatchRef.current = null;
          slashMatchRef.current = null;
          ed.replaceChildren(...buildDomNodesFromSegments(segments, currentUserId));
        },
      }),
      [
        currentUserId,
        disarmToken,
        endRange,
        getEditorRange,
        insertNodeAtRange,
        onSetPopover,
        refreshMentionState,
        selectRange,
      ]
    );

    useEffect(() => {
      const ed = editorRef.current;
      if (!ed) return;
      const replaceArmed = (event: InputEvent) => {
        const token = armedTokenRef.current;
        if (!token || !ed.contains(token) || !event.inputType.startsWith('insert')) return;
        if (event.cancelable && event.inputType === 'insertText' && event.data) {
          event.preventDefault();
          insertNodeAtRange(event.data);
          refreshMentionState();
        } else {
          removeTokenEl(token);
        }
      };
      ed.addEventListener('beforeinput', replaceArmed);
      return () => ed.removeEventListener('beforeinput', replaceArmed);
    }, [insertNodeAtRange, refreshMentionState, removeTokenEl]);

    useEffect(() => {
      const handleSelectionChange = () => {
        const r = getEditorRange();
        if (!r) return;
        lastRangeRef.current = r.cloneRange();
        disarmToken();
        if (
          r.collapsed ||
          activePopoverRef.current?.kind === 'mention' ||
          activePopoverRef.current?.kind === 'slash'
        ) {
          refreshMentionState();
        }
      };
      document.addEventListener('selectionchange', handleSelectionChange);
      return () => document.removeEventListener('selectionchange', handleSelectionChange);
    }, [disarmToken, getEditorRange, refreshMentionState]);

    const handleTwoStepDelete = (e: React.KeyboardEvent, backward: boolean): boolean => {
      const ed = editorRef.current;
      const r = getEditorRange();
      if (!ed || !r) return false;
      if (armedTokenRef.current && ed.contains(armedTokenRef.current)) {
        e.preventDefault();
        removeTokenEl(armedTokenRef.current);
        return true;
      }
      const el = findAdjacentTokenForDelete(ed, r, backward);
      if (!el) return false;
      e.preventDefault();
      if (activePopoverRef.current?.kind === 'mention') onSetPopover(null);
      armedTokenRef.current = el;
      el.classList.add('msg-token-armed');
      return true;
    };

    return (
      <div className="relative">
        <EditorPopovers
          activePopover={activePopover}
          candidates={candidates}
          slashCommands={slashCommands}
          allMembers={members}
          pickIndex={pickIndex}
          onHoverIndex={setPickIndex}
          onChooseMember={chooseMember}
          onChooseSlashCommand={chooseSlashCommand}
          onInspectResource={onInspectResource}
          onRemoveToken={removeTokenEl}
          onClosePopover={() => onSetPopover(null)}
        />

        <div
          ref={editorRef}
          role="textbox"
          aria-label="输入消息"
          aria-multiline="true"
          aria-autocomplete="list"
          contentEditable={!disabled}
          suppressContentEditableWarning
          spellCheck={false}
          data-placeholder={placeholder}
          className={cn(
            'msg-editor px-4 pt-3 pb-1.5 text-body leading-relaxed text-foreground',
            disabled && 'pointer-events-none opacity-55'
          )}
          onClick={(e) => {
            const tokenEl = (e.target as HTMLElement).closest<HTMLElement>('[data-swhi-resource]');
            if (tokenEl?.dataset.swhiResource) {
              try {
                const resource = JSON.parse(tokenEl.dataset.swhiResource) as BusinessResourceRef;
                onSetPopover({
                  kind: 'tokenMenu',
                  anchor: toAnchorBox(tokenEl.getBoundingClientRect()),
                  el: tokenEl,
                  resource,
                });
                return;
              } catch {
                // ignore
              }
            }
            if (activePopoverRef.current?.kind === 'tokenMenu') onSetPopover(null);
            refreshMentionState();
          }}
          onCompositionStart={() => {
            if (armedTokenRef.current && editorRef.current?.contains(armedTokenRef.current)) {
              removeTokenEl(armedTokenRef.current);
            }
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
            emitChange();
            refreshMentionState();
          }}
          onInput={() => {
            if (composingRef.current) return;
            disarmToken();
            if (activePopoverRef.current?.kind === 'tokenMenu') onSetPopover(null);
            emitChange();
            refreshMentionState();
          }}
          onPaste={(e) => {
            e.preventDefault();
            const text = e.clipboardData.getData('text/plain');
            if (text) insertNodeAtRange(text);
            refreshMentionState();
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || composingRef.current || e.keyCode === 229) return;
            if (mentionOpen || slashOpen) {
              const listLen = mentionOpen ? candidates.length : slashCommands.length;
              if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && listLen > 0) {
                e.preventDefault();
                setPickIndex(
                  (prev) => (prev + (e.key === 'ArrowDown' ? 1 : -1) + listLen) % listLen
                );
                return;
              }
              if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && listLen > 0)) {
                e.preventDefault();
                if (mentionOpen) {
                  if (candidates[pickIndex]) chooseMember(candidates[pickIndex]!);
                  else onSetPopover(null);
                } else if (slashCommands[pickIndex]) {
                  chooseSlashCommand(slashCommands[pickIndex]!);
                } else {
                  onSetPopover(null);
                }
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onSetPopover(null);
                return;
              }
            }
            if (
              (e.key === 'Backspace' || e.key === 'Delete') &&
              handleTwoStepDelete(e, e.key === 'Backspace')
            ) {
              return;
            }
            if (
              armedTokenRef.current &&
              editorRef.current?.contains(armedTokenRef.current) &&
              e.key.length === 1 &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.altKey
            ) {
              e.preventDefault();
              removeTokenEl(armedTokenRef.current);
              insertNodeAtRange(e.key);
              refreshMentionState();
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (e.shiftKey) {
                if (mentionOpen) onSetPopover(null);
                insertNodeAtRange('\n');
              } else {
                onSubmit();
              }
              return;
            }
            if (e.key === 'Escape') {
              if (editingToken) {
                e.stopPropagation();
                onSetPopover(null);
              } else if (armedTokenRef.current) {
                e.stopPropagation();
                disarmToken();
              }
            }
          }}
        />
      </div>
    );
  }
);
