import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { BusinessResourceRef, MessageSegment } from '@swhi/system-contracts';
import { cn } from '@swhi/system-ui';
import type { ConversationMemberItem } from './api';
import { matchesPinyinQuery } from './chat-format';
import { EditorPopovers } from './EditorPopovers';
import {
  toAnchorBox,
  type ActiveMessagePopover,
  type AnchorBox,
} from './popover-types';
import {
  createTokenElement,
  findAdjacentTokenForDelete,
  matchAtRangeInEditor,
  readSegmentsFromDom,
  type MentionMatch,
} from './rich-editor-dom';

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
  activePopover: ActiveMessagePopover;
  onSetPopover: (next: ActiveMessagePopover) => void;
  onSegmentsChange: (segments: MessageSegment[]) => void;
  onSubmit: () => void;
  onInspectResource?: (resource: BusinessResourceRef, anchor: AnchorBox) => void;
}

export const RichMessageEditor = forwardRef<RichMessageEditorHandle, RichMessageEditorProps>(
  function RichMessageEditor(
    {
      disabled,
      placeholder,
      currentUserId,
      members,
      activePopover,
      onSetPopover,
      onSegmentsChange,
      onSubmit,
      onInspectResource,
    },
    ref
  ) {
    const editorRef = useRef<HTMLDivElement>(null);
    const lastRangeRef = useRef<Range | null>(null);
    const composingRef = useRef(false);
    const armedTokenRef = useRef<HTMLElement | null>(null);
    const mentionMatchRef = useRef<MentionMatch | null>(null);
    const activePopoverRef = useRef(activePopover);
    activePopoverRef.current = activePopover;

    const [mentionQuery, setMentionQuery] = useState('');
    const [pickIndex, setPickIndex] = useState(0);

    const mentionOpen = activePopover?.kind === 'mention';
    const editingToken = activePopover?.kind === 'tokenMenu' ? activePopover : null;

    const candidates = useMemo(
      () =>
        members
          .filter((m) => m.userId !== currentUserId)
          .filter((m) => matchesPinyinQuery(`${m.displayName} ${m.subtitle ?? ''}`, mentionQuery)),
      [currentUserId, members, mentionQuery]
    );

    const disarmToken = useCallback(() => {
      if (armedTokenRef.current) {
        armedTokenRef.current.classList.remove('msg-token-armed');
        armedTokenRef.current = null;
      }
    }, []);

    const getEditorRange = useCallback((): Range | null => {
      const ed = editorRef.current;
      const sel = window.getSelection();
      if (!ed || !sel || sel.rangeCount === 0) return null;
      const r = sel.getRangeAt(0);
      return ed.contains(r.commonAncestorContainer) ? r : null;
    }, []);

    const selectRange = useCallback((r: Range) => {
      const ed = editorRef.current;
      const sel = window.getSelection();
      if (!ed || !sel) return;
      ed.focus({ preventScroll: true });
      sel.removeAllRanges();
      sel.addRange(r);
      lastRangeRef.current = r.cloneRange();
    }, []);

    const endRange = useCallback((): Range | null => {
      const ed = editorRef.current;
      if (!ed) return null;
      const r = document.createRange();
      r.selectNodeContents(ed);
      r.collapse(false);
      return r;
    }, []);

    const emitChange = useCallback(() => {
      const ed = editorRef.current;
      if (!ed) return;
      if (!ed.textContent && ed.children.length === 1 && ed.firstChild?.nodeName === 'BR') {
        ed.replaceChildren();
      }
      onSegmentsChange(readSegmentsFromDom(ed));
    }, [onSegmentsChange]);

    const getCaretAnchor = useCallback((r: Range | null): AnchorBox => {
      if (r) {
        const rect = r.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0 || rect.top > 0 || rect.left > 0) {
          return toAnchorBox(rect);
        }
      }
      const ed = editorRef.current;
      if (ed) {
        const rect = ed.getBoundingClientRect();
        return toAnchorBox(rect);
      }
      return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
    }, []);

    const refreshMentionState = useCallback(() => {
      const ed = editorRef.current;
      if (!ed || composingRef.current) return;
      const r = getEditorRange();
      const matched = matchAtRangeInEditor(ed, r);
      if (!matched) {
        mentionMatchRef.current = null;
        if (activePopoverRef.current?.kind === 'mention') {
          onSetPopover(null);
        }
        return;
      }
      mentionMatchRef.current = matched;
      setMentionQuery(matched.query);
      setPickIndex(0);
      onSetPopover({ kind: 'mention', anchor: getCaretAnchor(matched.range) });
    }, [getCaretAnchor, getEditorRange, onSetPopover]);

    const removeTokenEl = useCallback(
      (tokenEl: HTMLElement) => {
        const ed = editorRef.current;
        if (!ed || !ed.contains(tokenEl)) return;
        const before = document.createRange();
        before.setStartBefore(tokenEl);
        before.collapse(true);
        const next = tokenEl.nextSibling;
        if (next?.nodeType === Node.TEXT_NODE && next.textContent?.startsWith(' ')) {
          (next as Text).deleteData(0, 1);
        }
        tokenEl.remove();
        disarmToken();
        if (activePopoverRef.current?.kind === 'tokenMenu') onSetPopover(null);
        ed.normalize();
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
        r.deleteContents();
        if (typeof payload === 'string') {
          const textNode = document.createTextNode(payload);
          r.insertNode(textNode);
          r.setStart(textNode, textNode.length);
        } else {
          const tokenEl = createTokenElement(payload, currentUserId, true);
          r.insertNode(tokenEl);
          const space = document.createTextNode(' ');
          tokenEl.after(space);
          r.setStart(space, 1);
        }
        r.collapse(true);
        selectRange(r);
        ed.normalize();
        emitChange();
      },
      [
        currentUserId,
        disarmToken,
        emitChange,
        endRange,
        getEditorRange,
        onSetPopover,
        removeTokenEl,
        selectRange,
      ]
    );

    const chooseMember = useCallback(
      (member: ConversationMemberItem) => {
        const range = mentionMatchRef.current?.range ?? null;
        mentionMatchRef.current = null;
        onSetPopover(null);
        insertNodeAtRange(
          {
            v: 1,
            type: 'user',
            id: member.userId,
            provider: 'system.platform',
            label: member.displayName,
          },
          range
        );
      },
      [insertNodeAtRange, onSetPopover]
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
            activePopoverRef.current?.kind === 'tokenMenu'
          ) {
            onSetPopover(null);
          }
          lastRangeRef.current = null;
          mentionMatchRef.current = null;
          const nodes = segments.map((seg) =>
            seg.kind === 'text'
              ? document.createTextNode(seg.text)
              : createTokenElement(seg.resource, currentUserId, false)
          );
          ed.replaceChildren(...nodes);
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
        // WebKit can discard the pending insertion if its target was just removed.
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

    // Keep caret range and @ mention state in sync whenever user moves cursor
    useEffect(() => {
      const handleSelectionChange = () => {
        const r = getEditorRange();
        if (!r) return;
        lastRangeRef.current = r.cloneRange();
        disarmToken();
        if (r.collapsed || activePopoverRef.current?.kind === 'mention') refreshMentionState();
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
          pickIndex={pickIndex}
          onHoverIndex={setPickIndex}
          onChooseMember={chooseMember}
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
            if (mentionOpen) {
              if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && candidates.length > 0) {
                e.preventDefault();
                setPickIndex(
                  (prev) => (prev + (e.key === 'ArrowDown' ? 1 : -1) + candidates.length) % candidates.length
                );
                return;
              }
              if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && candidates.length > 0)) {
                e.preventDefault();
                if (candidates[pickIndex]) chooseMember(candidates[pickIndex]!);
                else onSetPopover(null);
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
            // P1 fix: typing a printable character while a token is armed replaces the armed token!
            if (
              armedTokenRef.current &&
              editorRef.current?.contains(armedTokenRef.current) &&
              e.key.length === 1 &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.altKey
            ) {
              e.preventDefault();
              const targetToken = armedTokenRef.current;
              removeTokenEl(targetToken);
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
