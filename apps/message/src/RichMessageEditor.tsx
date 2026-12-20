import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { BusinessResourceRef, MessageSegment } from '@swhi/system-contracts';
import { Avatar, AvatarFallback, cn } from '@swhi/system-ui';
import { CornerDownLeft, PanelRight, X } from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import { formatResourceLabel, getMonogram } from './chat-format';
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
  onSegmentsChange: (segments: MessageSegment[]) => void;
  onSubmit: () => void;
  onInspectResource?: (resource: BusinessResourceRef) => void;
}

export const RichMessageEditor = forwardRef<RichMessageEditorHandle, RichMessageEditorProps>(
  function RichMessageEditor(
    { disabled, placeholder, currentUserId, members, onSegmentsChange, onSubmit, onInspectResource },
    ref
  ) {
    const editorRef = useRef<HTMLDivElement>(null);
    const lastRangeRef = useRef<Range | null>(null);
    const composingRef = useRef(false);
    const armedTokenRef = useRef<HTMLElement | null>(null);
    const mentionMatchRef = useRef<MentionMatch | null>(null);

    const [mentionOpen, setMentionOpen] = useState(false);
    const [mentionQuery, setMentionQuery] = useState('');
    const [pickIndex, setPickIndex] = useState(0);
    const [editingToken, setEditingToken] = useState<{
      el: HTMLElement;
      resource: BusinessResourceRef;
    } | null>(null);

    const candidates = members
      .filter((m) => m.userId !== currentUserId)
      .filter((m) => {
        const q = mentionQuery.trim().toLowerCase();
        return !q || `${m.displayName} ${m.subtitle ?? ''}`.toLowerCase().includes(q);
      });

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

    const refreshMentionState = useCallback(() => {
      const ed = editorRef.current;
      if (!ed || composingRef.current) return;
      const matched = matchAtRangeInEditor(ed, getEditorRange());
      if (!matched) {
        mentionMatchRef.current = null;
        setMentionOpen(false);
        return;
      }
      mentionMatchRef.current = matched;
      setMentionQuery(matched.query);
      setPickIndex(0);
      setMentionOpen(true);
    }, [getEditorRange]);

    const insertNodeAtRange = useCallback(
      (payload: string | BusinessResourceRef, overrideRange?: Range | null) => {
        const ed = editorRef.current;
        if (!ed) return;
        disarmToken();
        setEditingToken(null);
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
      [currentUserId, disarmToken, emitChange, endRange, getEditorRange, selectRange]
    );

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
        setEditingToken(null);
        ed.normalize();
        selectRange(before);
        emitChange();
      },
      [disarmToken, emitChange, selectRange]
    );

    const chooseMember = useCallback(
      (member: ConversationMemberItem) => {
        const range = mentionMatchRef.current?.range ?? null;
        mentionMatchRef.current = null;
        setMentionOpen(false);
        insertNodeAtRange(
          { v: 1, type: 'user', id: member.userId, provider: 'system.platform', label: member.displayName },
          range
        );
      },
      [insertNodeAtRange]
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
          setMentionOpen(false);
          setEditingToken(null);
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
      [currentUserId, disarmToken, endRange, getEditorRange, insertNodeAtRange, refreshMentionState, selectRange]
    );

    useEffect(() => {
      const handleSelectionChange = () => {
        const r = getEditorRange();
        if (!r) return;
        lastRangeRef.current = r.cloneRange();
        if (r.collapsed) disarmToken();
      };
      document.addEventListener('selectionchange', handleSelectionChange);
      return () => document.removeEventListener('selectionchange', handleSelectionChange);
    }, [disarmToken, getEditorRange]);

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
      setMentionOpen(false);
      armedTokenRef.current = el;
      el.classList.add('msg-token-armed');
      return true;
    };

    return (
      <div className="relative">
        {mentionOpen ? (
          <div
            role="listbox"
            aria-label="选择会话成员"
            className="msg-anim-rise absolute bottom-full left-0 z-30 mb-2 w-76 overflow-hidden rounded-2xl border border-border bg-popover/95 p-1.5 shadow-float backdrop-blur-xl"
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
                      onMouseEnter={() => setPickIndex(i)}
                      onClick={() => chooseMember(m)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                        active ? 'bg-primary/12 text-primary' : 'text-foreground hover:bg-muted/70'
                      )}
                    >
                      <Avatar className="size-7 shrink-0">
                        <AvatarFallback className="bg-muted text-caption font-semibold text-foreground/80">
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

        {editingToken ? (
          <div className="msg-anim-rise absolute bottom-full left-3 z-30 mb-2 w-56 rounded-2xl border border-border bg-popover/95 p-1.5 shadow-float backdrop-blur-xl">
            <div className="truncate px-2.5 py-1.5 text-supporting font-semibold text-foreground">
              {formatResourceLabel(editingToken.resource)}
            </div>
            {onInspectResource ? (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onInspectResource(editingToken.resource);
                  setEditingToken(null);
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
              onClick={() => removeTokenEl(editingToken.el)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-destructive hover:bg-muted"
            >
              <X className="size-3.5" />
              <span>移除此引用</span>
            </button>
          </div>
        ) : null}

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
                setEditingToken({ el: tokenEl, resource });
                setMentionOpen(false);
                return;
              } catch {
                // ignore
              }
            }
            setEditingToken(null);
          }}
          onCompositionStart={() => { composingRef.current = true; }}
          onCompositionEnd={() => {
            composingRef.current = false;
            emitChange();
            refreshMentionState();
          }}
          onInput={() => {
            if (composingRef.current) return;
            disarmToken();
            setEditingToken(null);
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
                setPickIndex((prev) => (prev + (e.key === 'ArrowDown' ? 1 : -1) + candidates.length) % candidates.length);
                return;
              }
              if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && candidates.length > 0)) {
                e.preventDefault();
                if (candidates[pickIndex]) chooseMember(candidates[pickIndex]!);
                else setMentionOpen(false);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setMentionOpen(false);
                return;
              }
            }
            if ((e.key === 'Backspace' || e.key === 'Delete') && handleTwoStepDelete(e, e.key === 'Backspace')) {
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (e.shiftKey) {
                setMentionOpen(false);
                insertNodeAtRange('\n');
              } else {
                onSubmit();
              }
              return;
            }
            if (e.key === 'Escape') {
              if (editingToken) {
                e.stopPropagation();
                setEditingToken(null);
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
